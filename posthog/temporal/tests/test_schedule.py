from collections.abc import Awaitable, Callable

import pytest
from unittest import mock

from django.conf import settings
from django.test import override_settings

from temporalio.client import Client, Schedule, ScheduleActionStartWorkflow
from temporalio.service import RPCError, RPCStatusCode

from posthog.temporal.ai_observability.trace_clustering import constants as trace_clustering_constants
from posthog.temporal.common.registration import TemporalRegistration
from posthog.temporal.schedule import (
    a_init_general_queue_schedules,
    cleanup_non_cloud_ai_observability_schedules,
    cleanup_replay_count_metrics_schedule,
    cleanup_retired_evaluation_clustering_schedules,
    cleanup_retired_ingestion_acceptance_test_turbo_schedule,
    create_wa_digest_notification_schedule,
    create_wa_weekly_digest_schedule,
    schedules,
)

from products.ai_observability.backend.facade.temporal import EVAL_SUGGESTIONS_SCHEDULE_ID


# Both WA digest schedules pin their task queue, and the worker registers those workflows on
# WEEKLY_DIGEST_TASK_QUEUE. If a later edit repoints or hardcodes only the schedule side, the
# schedules fire into a queue nobody polls, which stays invisible for a week because both digests are
# weekly. The setting is overridden to a distinct value because every task queue setting collapses to
# one shared dev queue under DEBUG, so asserting against the un-overridden symbol would also pass if
# the schedules pointed at some other queue's setting.
@pytest.mark.asyncio
@override_settings(WEEKLY_DIGEST_TASK_QUEUE="weekly-digest-task-queue-under-test")
async def test_wa_digest_schedules_target_the_weekly_digest_queue() -> None:
    captured: list[Schedule] = []

    with (
        mock.patch("posthog.temporal.schedule.a_schedule_exists", new=mock.AsyncMock(return_value=False)),
        mock.patch(
            "posthog.temporal.schedule.a_create_schedule",
            new=mock.AsyncMock(side_effect=lambda client, schedule_id, schedule, **kwargs: captured.append(schedule)),
        ),
    ):
        await create_wa_weekly_digest_schedule(mock.MagicMock())
        await create_wa_digest_notification_schedule(mock.MagicMock())

    task_queues: list[str] = []
    for schedule in captured:
        assert isinstance(schedule.action, ScheduleActionStartWorkflow)
        task_queues.append(schedule.action.task_queue)

    assert task_queues == [settings.WEEKLY_DIGEST_TASK_QUEUE] * 2


# The reaper converges self-hosted instances that still hold clustering schedule rows a prior release
# created. It must delete all of them there, and nothing where the coordinators still register, which
# is cloud and a local DEBUG install.
@pytest.mark.asyncio
@pytest.mark.parametrize(
    "cloud_deployment,debug,expected_deleted",
    [
        (
            None,
            False,
            [
                trace_clustering_constants.COORDINATOR_SCHEDULE_ID,
                trace_clustering_constants.GENERATION_COORDINATOR_SCHEDULE_ID,
                EVAL_SUGGESTIONS_SCHEDULE_ID,
            ],
        ),
        ("US", False, []),
        (None, True, []),
    ],
)
async def test_cleanup_non_cloud_ai_observability_schedules(cloud_deployment, debug, expected_deleted) -> None:
    deleted: list[str] = []

    with (
        override_settings(CLOUD_DEPLOYMENT=cloud_deployment, DEBUG=debug),
        mock.patch("posthog.temporal.schedule.a_schedule_exists", new=mock.AsyncMock(return_value=True)),
        mock.patch(
            "posthog.temporal.schedule.a_delete_schedule",
            new=mock.AsyncMock(side_effect=lambda client, schedule_id: deleted.append(schedule_id)),
        ),
    ):
        await cleanup_non_cloud_ai_observability_schedules(mock.MagicMock())

    assert deleted == expected_deleted


@pytest.mark.asyncio
@pytest.mark.parametrize("schedule_exists", [False, True])
@pytest.mark.parametrize(
    "cleanup,retired_ids",
    [
        (
            cleanup_retired_evaluation_clustering_schedules,
            {"llma-evaluation-sampler-schedule", "llma-evaluation-clustering-coordinator-schedule"},
        ),
        (cleanup_retired_ingestion_acceptance_test_turbo_schedule, {"ingestion-acceptance-test-turbo-schedule"}),
    ],
)
async def test_retired_schedules_are_removed(
    cleanup: Callable[[Client], Awaitable[None]], retired_ids: set[str], schedule_exists: bool
) -> None:
    client = mock.MagicMock(spec=Client)
    handle = client.get_schedule_handle.return_value
    handle.describe = mock.AsyncMock(
        side_effect=None if schedule_exists else RPCError("not found", RPCStatusCode.NOT_FOUND, b"")
    )
    handle.delete = mock.AsyncMock()

    assert cleanup in schedules
    await cleanup(client)

    assert {call.args[0] for call in client.get_schedule_handle.call_args_list} == retired_ids
    assert handle.delete.await_count == len(retired_ids) * int(schedule_exists)
    client.create_schedule.assert_not_awaited()


@pytest.mark.asyncio
async def test_retired_workflow_cleanup_skips_runs_that_already_closed() -> None:
    client = mock.MagicMock(spec=Client)
    terminated: list[str] = []

    async def list_workflows(query: str):
        for workflow_id in ["closed-run", "open-run"]:
            yield mock.MagicMock(id=workflow_id, run_id="run")

    def get_workflow_handle(workflow_id: str, run_id: str):
        async def terminate(reason: str) -> None:
            if workflow_id == "closed-run":
                raise RPCError("workflow execution already completed", RPCStatusCode.NOT_FOUND, b"")
            terminated.append(workflow_id)

        return mock.MagicMock(terminate=terminate)

    client.list_workflows.side_effect = list_workflows
    client.get_workflow_handle.side_effect = get_workflow_handle

    with mock.patch("posthog.temporal.schedule.a_schedule_exists", new=mock.AsyncMock(return_value=False)):
        await cleanup_replay_count_metrics_schedule(client)

    assert terminated == ["open-run"]


@pytest.mark.asyncio
async def test_declared_schedule_reconcilers_run_with_the_core_ones() -> None:
    reconciled: list[str] = []

    async def core_reconciler(client: Client) -> None:
        reconciled.append("core")

    async def declared_reconciler(client: Client) -> None:
        reconciled.append("declared")

    declared = TemporalRegistration(schedules=(declared_reconciler,))
    with (
        mock.patch("posthog.temporal.schedule.async_connect", mock.AsyncMock()),
        mock.patch("posthog.temporal.schedule.schedules", [core_reconciler]),
        mock.patch("posthog.temporal.schedule.combined_registration", return_value=declared),
    ):
        await a_init_general_queue_schedules()

    assert sorted(reconciled) == ["core", "declared"]
