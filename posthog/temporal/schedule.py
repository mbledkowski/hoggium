import asyncio
from datetime import timedelta

from django.conf import settings

import structlog
from asgiref.sync import async_to_sync
from temporalio import common
from temporalio.client import (
    Client,
    Schedule,
    ScheduleActionStartWorkflow,
    ScheduleAlreadyRunningError,
    ScheduleCalendarSpec,
    ScheduleIntervalSpec,
    ScheduleOverlapPolicy,
    SchedulePolicy,
    ScheduleRange,
    ScheduleSpec,
)

from posthog.cloud_utils import is_cloud
from posthog.slo.types import SloArea, SloConfig, SloOperation
from posthog.temporal.ai_observability.eval_reports.schedule import (
    create_count_trigger_schedule,
    create_eval_reports_schedule,
)
from posthog.temporal.ai_observability.trace_clustering import constants as trace_clustering_constants
from posthog.temporal.ai_observability.trace_clustering.schedule import (
    create_generation_clustering_coordinator_schedule,
    create_trace_clustering_coordinator_schedule,
)
from posthog.temporal.alerts.schedule import (
    create_cleanup_alert_checks_schedule,
    create_run_investigation_safety_net_schedule,
    create_schedule_due_alert_checks_schedule,
)
from posthog.temporal.common.client import async_connect
from posthog.temporal.common.registration import combined_registration
from posthog.temporal.common.schedule import a_create_schedule, a_delete_schedule, a_schedule_exists, a_update_schedule
from posthog.temporal.health_checks.schedule import create_health_check_schedules
from posthog.temporal.ingestion_acceptance_test.schedule import create_ingestion_acceptance_test_schedule
from posthog.temporal.mcp_analytics.intent_clustering.schedule import create_intent_clustering_coordinator_schedule
from posthog.temporal.session_replay.enforce_max_replay_retention.types import EnforceMaxReplayRetentionInput
from posthog.temporal.session_replay.replay_count_metrics.types import ReplayCountMetricsInput
from posthog.temporal.sync_events_retention.types import SyncEventsRetentionInput
from posthog.temporal.warehouse_sources_queue_partition_management.schedule import (
    create_warehouse_sources_queue_partition_management_schedule,
)
from posthog.temporal.weekly_digest.types import WeeklyDigestInput

from products.ai_observability.backend.facade.temporal import EVAL_SUGGESTIONS_SCHEDULE_ID
from products.error_tracking.backend.facade.temporal import RecommendationsRefreshInputs
from products.managed_warehouse.backend.facade.temporal import DucklakeCompactionInput
from products.web_analytics.backend.temporal.digest_notification.types import WADigestNotificationInput
from products.web_analytics.backend.temporal.weekly_digest.types import WAWeeklyDigestInput

logger = structlog.get_logger(__name__)


async def _delete_retired_schedules(client: Client, schedule_ids: list[str]) -> None:
    """Delete schedules whose workflows are gone. Any in-flight run ends on its own execution timeout."""
    for schedule_id in schedule_ids:
        if await a_schedule_exists(client, schedule_id):
            await a_delete_schedule(client, schedule_id)


async def cleanup_sync_vectors_schedule(client: Client):
    await _delete_retired_schedules(client, ["ai-sync-vectors-schedule"])


async def cleanup_retired_replay_vision_schedules(client: Client):
    await _delete_retired_schedules(
        client, ["replay-vision-search-suggestions-refresher-schedule", "replay-vision-jev-watch-rank-schedule"]
    )


async def cleanup_retired_logs_alert_check_schedule(client: Client):
    await _delete_retired_schedules(client, ["logs-alert-check-schedule"])


async def cleanup_purge_deleted_recording_metadata_schedule(client: Client) -> None:
    await _delete_retired_schedules(client, ["purge-deleted-recording-metadata-schedule"])
    # The old schedule set no execution timeout, and no worker serves the workflow any more, so a run
    # still open would retry its next task forever.
    async for execution in client.list_workflows(
        query='WorkflowType = "purge-deleted-recording-metadata" AND ExecutionStatus = "Running"'
    ):
        await client.get_workflow_handle(execution.id, run_id=execution.run_id).terminate(
            reason="the purge moved to the replay_metadata_purge Dagster job"
        )


async def create_enforce_max_replay_retention_schedule(client: Client):
    """Create or update the schedule for the enforce max replay retention workflow.

    This schedule runs daily at 1 AM UTC.
    """
    enforce_max_replay_retention_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "enforce-max-replay-retention",
            EnforceMaxReplayRetentionInput(dry_run=False),
            id="enforce-max-replay-retention-schedule",
            task_queue=settings.SESSION_REPLAY_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=1,
            ),
        ),
        spec=ScheduleSpec(
            calendars=[
                ScheduleCalendarSpec(
                    comment="Daily at 1 AM UTC",
                    hour=[ScheduleRange(start=1, end=1)],
                )
            ]
        ),
    )

    if await a_schedule_exists(client, "enforce-max-replay-retention-schedule"):
        await a_update_schedule(client, "enforce-max-replay-retention-schedule", enforce_max_replay_retention_schedule)
    else:
        await a_create_schedule(
            client,
            "enforce-max-replay-retention-schedule",
            enforce_max_replay_retention_schedule,
            trigger_immediately=False,
        )


async def create_sync_events_retention_schedule(client: Client):
    """Create or update the schedule for the events retention sync workflow.

    Runs daily at 02:22 UTC — an off-the-hour minute so it doesn't pile onto the cluster of jobs that fire at the
    top of the hour.
    """
    sync_events_retention_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "sync-events-retention",
            SyncEventsRetentionInput(
                dry_run=False,
                slo=SloConfig(
                    operation=SloOperation.SYNC_EVENTS_RETENTION,
                    area=SloArea.ANALYTIC_PLATFORM,
                    team_id=0,
                    resource_id="sync-events-retention",
                    distinct_id="sync-events-retention",
                ),
            ),
            id="sync-events-retention-schedule",
            task_queue=settings.ANALYTICS_PLATFORM_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=1,
            ),
        ),
        spec=ScheduleSpec(
            calendars=[
                ScheduleCalendarSpec(
                    comment="Daily at 02:22 UTC",
                    hour=[ScheduleRange(start=2, end=2)],
                    minute=[ScheduleRange(start=22, end=22)],
                )
            ]
        ),
    )

    if await a_schedule_exists(client, "sync-events-retention-schedule"):
        await a_update_schedule(client, "sync-events-retention-schedule", sync_events_retention_schedule)
    else:
        await a_create_schedule(
            client,
            "sync-events-retention-schedule",
            sync_events_retention_schedule,
            trigger_immediately=False,
        )


async def create_weekly_digest_schedule(client: Client):
    """Create or update the schedule for the weekly digest workflow.

    This schedule runs weekly at Monday 5 AM UTC.
    """
    weekly_digest_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "weekly-digest",
            WeeklyDigestInput(),
            id="weekly-digest-schedule",
            task_queue=settings.WEEKLY_DIGEST_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=1,
            ),
        ),
        spec=ScheduleSpec(
            calendars=[
                ScheduleCalendarSpec(
                    comment="Weekly at Monday 5 AM UTC",
                    hour=[ScheduleRange(start=5, end=5)],
                    day_of_week=[ScheduleRange(start=1, end=1)],
                )
            ]
        ),
    )

    if await a_schedule_exists(client, "weekly-digest-schedule"):
        await a_update_schedule(client, "weekly-digest-schedule", weekly_digest_schedule)
    else:
        await a_create_schedule(
            client,
            "weekly-digest-schedule",
            weekly_digest_schedule,
            trigger_immediately=False,
        )


async def create_wa_weekly_digest_schedule(client: Client):
    """Create or update the schedule for the WA weekly digest workflow."""
    wa_digest_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "wa-weekly-digest",
            WAWeeklyDigestInput(),
            id="wa-weekly-digest-schedule",
            task_queue=settings.WEEKLY_DIGEST_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=1,
            ),
        ),
        spec=ScheduleSpec(
            calendars=[
                ScheduleCalendarSpec(
                    comment="Weekly at Thursday 5 PM PT",
                    hour=[ScheduleRange(start=17, end=17)],
                    day_of_week=[ScheduleRange(start=4, end=4)],
                )
            ],
            time_zone_name="America/Los_Angeles",
        ),
    )

    if await a_schedule_exists(client, "wa-weekly-digest-schedule"):
        await a_update_schedule(client, "wa-weekly-digest-schedule", wa_digest_schedule)
    else:
        await a_create_schedule(
            client,
            "wa-weekly-digest-schedule",
            wa_digest_schedule,
            trigger_immediately=False,
        )


async def create_wa_digest_notification_schedule(client: Client):
    """Create or update the schedule for the WA digest notification workflow."""
    wa_digest_notification_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "wa-digest-notification",
            WADigestNotificationInput(),
            id="wa-digest-notification-schedule",
            task_queue=settings.WEEKLY_DIGEST_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=1,
            ),
        ),
        spec=ScheduleSpec(
            calendars=[
                ScheduleCalendarSpec(
                    comment="Weekly at Monday 9 AM PT",
                    hour=[ScheduleRange(start=9, end=9)],
                    day_of_week=[ScheduleRange(start=1, end=1)],
                )
            ],
            time_zone_name="America/Los_Angeles",
        ),
    )

    if await a_schedule_exists(client, "wa-digest-notification-schedule"):
        await a_update_schedule(client, "wa-digest-notification-schedule", wa_digest_notification_schedule)
    else:
        await a_create_schedule(
            client,
            "wa-digest-notification-schedule",
            wa_digest_notification_schedule,
            trigger_immediately=False,
        )


async def create_ducklake_compaction_schedule(client: Client):
    """Create or update the schedule for the DuckLake compaction workflow.

    This schedule runs every hour to compact small parquet files in DuckLake.
    """
    ducklake_compaction_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "ducklake-compaction",
            DucklakeCompactionInput(target_file_size="512MB"),
            id="ducklake-compaction-schedule",
            task_queue=settings.DUCKLAKE_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=3,
                initial_interval=timedelta(minutes=5),
            ),
        ),
        spec=ScheduleSpec(
            intervals=[ScheduleIntervalSpec(every=timedelta(hours=1), offset=timedelta(minutes=2))],
            jitter=timedelta(minutes=10),
        ),
    )

    if await a_schedule_exists(client, "ducklake-compaction-schedule"):
        await a_update_schedule(client, "ducklake-compaction-schedule", ducklake_compaction_schedule)
    else:
        await a_create_schedule(
            client,
            "ducklake-compaction-schedule",
            ducklake_compaction_schedule,
            trigger_immediately=False,
        )


async def create_replay_count_metrics_schedule(client: Client) -> None:
    """Create or update the schedule for the replay count metrics workflow.

    This schedule runs hourly at minute zero to preserve adjacent one-hour metric windows.
    """
    replay_count_metrics_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "replay-count-metrics",
            ReplayCountMetricsInput(),
            id="replay-count-metrics-schedule",
            task_queue=settings.SESSION_REPLAY_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=3,
            ),
        ),
        spec=ScheduleSpec(
            # nosemgrep: schedule-must-avoid-minute-zero -- the metric query reads a rolling hour with no cursor, so shifting the schedule skips data
            intervals=[ScheduleIntervalSpec(every=timedelta(hours=1))],
            jitter=timedelta(minutes=5),
        ),
    )

    if await a_schedule_exists(client, "replay-count-metrics-schedule"):
        await a_update_schedule(client, "replay-count-metrics-schedule", replay_count_metrics_schedule)
    else:
        await a_create_schedule(
            client,
            "replay-count-metrics-schedule",
            replay_count_metrics_schedule,
            trigger_immediately=False,
        )


async def cleanup_cohort_calculation_schedules(client: Client):
    """Delete the realtime cohort calculation and precalculated-data reconcile schedules.

    This ClickHouse-query-based path did not scale and was putting load on ClickHouse it could not
    carry. rust/cohort-stream-processor replaces it with incremental evaluation off the event stream,
    and owns reconciliation too (its workers/reconcile.rs and sweep/reconcile.rs), so nothing here
    needs to run on a cadence any more.

    The Python implementation is gone; this remains only to reap schedules in regions that
    haven't converged yet, and is safe to delete once they all have.
    """
    legacy_schedule_ids = [
        "realtime-cohort-calculation-p0-p50",
        "realtime-cohort-calculation-p50-p80",
        "realtime-cohort-calculation-p80-p90",
        "realtime-cohort-calculation-p90-p95",
        "realtime-cohort-calculation-p95-p99",
        "realtime-cohort-calculation-p99-p100",
        "realtime-cohort-calculation-p0-p90",
        "realtime-cohort-calculation-p95-p100",
        "realtime-cohort-calculation-schedule",
        "reconcile-precalculated-data-schedule",
    ]
    for schedule_id in legacy_schedule_ids:
        if await a_schedule_exists(client, schedule_id):
            await a_delete_schedule(client, schedule_id)


async def cleanup_non_cloud_ai_observability_schedules(client: Client):
    """Reap the AI observability clustering and eval suggestion schedules on non-cloud deployments.

    These coordinators reach the cloud-only guard in
    ``posthog.temporal.ai_observability.llm_endpoint``, so they register only where that guard lets
    them run: on cloud, or on a local DEBUG install. Temporal keeps a schedule until code deletes it,
    so dropping them from the registration list does not remove rows an earlier release already
    created. A self-hosted instance that deployed such a release keeps firing them every tick. Reap
    them so those instances converge. Where the coordinators do register this is a no-op, because
    the creators own these IDs.
    """
    if settings.DEBUG or is_cloud():
        return
    schedule_ids = [
        trace_clustering_constants.COORDINATOR_SCHEDULE_ID,
        trace_clustering_constants.GENERATION_COORDINATOR_SCHEDULE_ID,
        EVAL_SUGGESTIONS_SCHEDULE_ID,
    ]
    for schedule_id in schedule_ids:
        if await a_schedule_exists(client, schedule_id):
            await a_delete_schedule(client, schedule_id)


async def create_count_all_playlists_schedule(client: Client):
    """Create or update the schedule for the playlist counting workflow.

    This schedule runs hourly at minute 30, matching the previous Celery schedule.
    Uses SKIP overlap policy to prevent overlapping runs.
    """
    count_all_playlists_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "count-all-playlists",
            None,
            id="count-all-playlists-schedule",
            task_queue=settings.SESSION_REPLAY_TASK_QUEUE,
            retry_policy=common.RetryPolicy(
                maximum_attempts=3,
            ),
        ),
        spec=ScheduleSpec(
            intervals=[
                ScheduleIntervalSpec(every=timedelta(hours=1), offset=timedelta(minutes=30)),
            ],
        ),
        policy=SchedulePolicy(
            overlap=ScheduleOverlapPolicy.SKIP,
        ),
    )

    if await a_schedule_exists(client, "count-all-playlists-schedule"):
        await a_update_schedule(client, "count-all-playlists-schedule", count_all_playlists_schedule)
    else:
        await a_create_schedule(
            client,
            "count-all-playlists-schedule",
            count_all_playlists_schedule,
            trigger_immediately=False,
        )


async def create_error_tracking_recommendations_refresh_schedule(client: Client):
    """Hourly background refresh of error tracking recommendations.

    Sweeps every team that ingested an exception in the last 7 days and re-kicks each
    team's stale recommendations. Each recommendation self-throttles via its own
    ``refresh_interval`` (e.g. source_maps every 6h), so the hourly sweep only recomputes
    what has actually gone stale. SKIP overlap means a slow run never stacks on the next.
    """
    error_tracking_recommendations_refresh_schedule = Schedule(
        action=ScheduleActionStartWorkflow(
            "error-tracking-recommendations-refresh",
            RecommendationsRefreshInputs(),
            id="error-tracking-recommendations-refresh-schedule",
            task_queue=settings.ERROR_TRACKING_TASK_QUEUE,
            retry_policy=common.RetryPolicy(maximum_attempts=1),
        ),
        spec=ScheduleSpec(
            # Runs at :20 to keep it away from the API query surge at the top of the hour.
            intervals=[ScheduleIntervalSpec(every=timedelta(hours=1), offset=timedelta(minutes=20))],
            jitter=timedelta(minutes=5),
        ),
        policy=SchedulePolicy(overlap=ScheduleOverlapPolicy.SKIP),
    )

    if await a_schedule_exists(client, "error-tracking-recommendations-refresh-schedule"):
        await a_update_schedule(
            client,
            "error-tracking-recommendations-refresh-schedule",
            error_tracking_recommendations_refresh_schedule,
        )
    else:
        await a_create_schedule(
            client,
            "error-tracking-recommendations-refresh-schedule",
            error_tracking_recommendations_refresh_schedule,
            trigger_immediately=False,
        )


schedules = [
    cleanup_sync_vectors_schedule,
    create_count_all_playlists_schedule,
    create_error_tracking_recommendations_refresh_schedule,
    create_enforce_max_replay_retention_schedule,
    create_sync_events_retention_schedule,
    create_replay_count_metrics_schedule,
    create_weekly_digest_schedule,
    create_intent_clustering_coordinator_schedule,
    create_eval_reports_schedule,
    create_count_trigger_schedule,
    create_ducklake_compaction_schedule,
    cleanup_cohort_calculation_schedules,
    cleanup_non_cloud_ai_observability_schedules,
    create_ingestion_acceptance_test_schedule,
    create_warehouse_sources_queue_partition_management_schedule,
    create_health_check_schedules,
    create_wa_weekly_digest_schedule,
    create_wa_digest_notification_schedule,
    cleanup_retired_logs_alert_check_schedule,
    create_schedule_due_alert_checks_schedule,
    create_run_investigation_safety_net_schedule,
    create_cleanup_alert_checks_schedule,
    cleanup_retired_replay_vision_schedules,
    cleanup_purge_deleted_recording_metadata_schedule,
]

# AI observability clustering calls the cloud-only guard in
# posthog/temporal/ai_observability/llm_endpoint.py, which permits cloud and local DEBUG installs.
# Anywhere else these coordinators discover teams, spawn the labeling activity, and fail on that
# guard every run, so gate registration on the condition the guard itself uses. Eval suggestions run as
# a cloud experiment behind a feature flag, so they register under the same condition.
if settings.DEBUG or is_cloud():
    schedules.append(create_trace_clustering_coordinator_schedule)
    schedules.append(create_generation_clustering_coordinator_schedule)


async def a_init_general_queue_schedules():
    temporal = await async_connect()
    try:
        async with asyncio.TaskGroup() as tg:
            for schedule in [*schedules, *combined_registration().schedules]:
                tg.create_task(schedule(temporal))
    except* Exception as eg:
        for exc in eg.exceptions:
            logger.exception("Failed to initialize temporal schedules", error=exc)
            if not isinstance(exc, ScheduleAlreadyRunningError):
                raise exc


@async_to_sync
async def init_schedules():
    await a_init_general_queue_schedules()
