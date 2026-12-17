from contextlib import nullcontext
from copy import deepcopy
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from typing import ClassVar
from uuid import uuid4

import pytest
import time_machine
from posthog.test.base import BaseTest
from unittest.mock import patch

from django.db import connection

from parameterized import parameterized

from posthog.models import Organization, Team

from products.signals.backend.models import SignalSpend
from products.signals.backend.rated_usage_models import SignalRatedUsage
from products.signals.backend.rated_usage_tasks import (
    enqueue_signals_rated_usage,
    report_signals_rated_usage,
    report_signals_trial_grant,
)
from products.signals.backend.spend_billing import get_signals_spend_billing_credits_by_team
from products.signals.backend.test.test_billing import _at
from products.signals.backend.trial.models import SignalTrialGrant
from products.signals.backend.trial.rated_usage import trial_pool_id


class _FakeBillingManager:
    pools: ClassVar[list[dict]] = []
    deliveries: ClassVar[list[dict]] = []
    pool_errors: ClassVar[list[Exception]] = []
    record_errors: ClassVar[list[Exception | None]] = []
    hook: ClassVar[object] = None

    def __init__(self, license: object = None) -> None:
        self.license = license

    @classmethod
    def reset(cls) -> None:
        cls.pools = []
        cls.deliveries = []
        cls.pool_errors = []
        cls.record_errors = []
        cls.hook = None

    def _run_hook(self) -> None:
        if callable(self.hook):
            self.hook()  # type: ignore[operator]

    def open_external_credit_pool(self, organization: Organization, *, grant_id: str, cents: int, day: str) -> None:
        self._run_hook()
        type(self).pools.append({"organization_id": organization.id, "grant_id": grant_id, "cents": cents, "day": day})
        if type(self).pool_errors:
            raise type(self).pool_errors.pop(0)

    def record_rated_usage(self, organization: Organization, items: list[dict]) -> None:
        self._run_hook()
        type(self).deliveries.append({"organization_id": organization.id, "items": deepcopy(items)})
        if type(self).record_errors:
            error = type(self).record_errors.pop(0)
            if error is not None:
                raise error


@time_machine.travel(_at(12), tick=False)
class TestSignalsRatedUsage(BaseTest):
    def setUp(self) -> None:
        super().setUp()
        self.organization.usage = {"signals_spend_credits": {"billing_start_date": "2026-06-10"}}
        self.organization.save(update_fields=["usage"])
        _FakeBillingManager.reset()
        fake = SimpleNamespace(BillingManager=_FakeBillingManager)
        for target in (
            "products.signals.backend.rated_usage_tasks.billing_manager",
            "products.signals.backend.trial.rated_usage.billing_manager",
        ):
            patcher = patch(target, fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def _spend(
        self,
        amount: str,
        *,
        team: Team | None = None,
        day: int = 10,
        exempt: bool = False,
        usage_billing: bool = True,
        grant: SignalTrialGrant | None = None,
    ) -> None:
        with time_machine.travel(_at(day), tick=False):
            SignalSpend.objects.for_team((team or self.team).id).create(
                team=team or self.team,
                signal_id=uuid4(),
                kind=SignalSpend.Kind.AD_HOC,
                spend=Decimal(amount),
                finalized_at=_at(day),
                billing_exempt=exempt or grant is not None,
                usage_billing=usage_billing,
                trial_grant=grant,
            )

    def _grant(self, *, allowance_microusd: int = 10_000_000) -> SignalTrialGrant:
        with time_machine.travel(_at(9), tick=False):
            return SignalTrialGrant.objects.for_team(self.team.id).create(
                team_id=self.team.id,
                organization_id=self.organization.id,
                claimed_by_id=self.user.id,
                allowance_microusd=allowance_microusd,
            )

    @parameterized.expand([(10_000_000, 1000), (20_000_000, 2000)])
    def test_claimed_allowance_is_reported_before_any_usage(self, allowance: int, cents: int) -> None:
        grant = self._grant(allowance_microusd=allowance)
        report_signals_trial_grant.run(grant.team_id, str(grant.id))
        report_signals_trial_grant.run(grant.team_id, str(grant.id))
        grant.refresh_from_db()
        assert grant.billing_reported_at == _at(12)
        assert grant.billing_pool_allocated_cents == 0
        assert not SignalRatedUsage.objects.for_team(self.team.id).exists()
        assert _FakeBillingManager.pools == [
            {
                "organization_id": self.organization.id,
                "grant_id": trial_pool_id(grant),
                "cents": cents,
                "day": "2026-06-09",
            }
        ]

    def test_failed_pool_is_not_acknowledged(self) -> None:
        grant = self._grant()
        _FakeBillingManager.pool_errors = [RuntimeError("pool rejected")]
        with pytest.raises(RuntimeError, match="pool rejected"):
            report_signals_trial_grant.run(grant.team_id, str(grant.id))
        grant.refresh_from_db()
        assert grant.billing_reported_at is None

    def test_grant_reporting_cannot_issue_another_projects_pool(self) -> None:
        grant = self._grant()
        other_team = Team.objects.create(organization=self.organization, name="Another project")

        report_signals_trial_grant.run(other_team.id, str(grant.id))

        assert _FakeBillingManager.pools == []
        grant.refresh_from_db()
        assert grant.billing_reported_at is None

    @parameterized.expand(
        [("0.49", "10.51", 11, 0), ("0.51", "10.49", 11, 1), ("0.3", "0.3", 1, 0), ("19", "1200", 1219, 19)]
    )
    def test_trial_allocation_keeps_the_paid_meter_and_absorbs_spillover(
        self, paid: str, trial: str, total_cents: int, owed_cents: int
    ) -> None:
        grant = self._grant()
        self._spend(paid)
        self._spend(trial, grant=grant, usage_billing=False)
        self._spend("200", exempt=True)
        self._spend("300", usage_billing=False)
        savepoints = list(connection.savepoint_ids)

        def outside_snapshot_transaction() -> None:
            assert connection.savepoint_ids == savepoints

        _FakeBillingManager.hook = outside_snapshot_transaction
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        payload = _FakeBillingManager.deliveries[0]["items"][0]
        assert payload["cents"] == total_cents
        shares = payload["grants"]
        assert sum(share["cents"] for share in shares) == total_cents - owed_cents
        paid_meter = dict(get_signals_spend_billing_credits_by_team(_at(10, 0), _at(11, 0), self.organization.id))
        assert paid_meter.get(self.team.id, 0) == owed_cents
        assert _FakeBillingManager.pools[0] == {
            "organization_id": self.organization.id,
            "grant_id": trial_pool_id(grant),
            "cents": 1000,
            "day": "2026-06-09",
        }
        grant.refresh_from_db()
        assert grant.billing_pool_allocated_cents == min(total_cents - owed_cents, 1000)
        if total_cents - owed_cents > 1000:
            assert _FakeBillingManager.pools[1]["cents"] == 200
            assert _FakeBillingManager.pools[1]["day"] == "2026-06-10"
        assert SignalRatedUsage.objects.for_team(self.team.id).get().reported_at == _at(12)

    @parameterized.expand(
        [("timeout", TimeoutError("lost pool acknowledgement")), ("rejected", RuntimeError("pool rejected"))]
    )
    def test_pool_failure_prevents_usage_delivery_and_retries_the_frozen_allocation(
        self, _name: str, failure: Exception
    ) -> None:
        grant = self._grant()
        self._spend("600", grant=grant)
        _FakeBillingManager.pool_errors = [failure]
        with pytest.raises(type(failure)):
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert len(_FakeBillingManager.pools) == 1
        assert _FakeBillingManager.deliveries == []
        delivery = SignalRatedUsage.objects.for_team(self.team.id).get()
        frozen = delivery.grants
        assert delivery.reported_at is None
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        delivery.refresh_from_db()
        grant.refresh_from_db()
        assert delivery.grants == frozen
        assert delivery.reported_at == _at(12)
        assert grant.billing_pool_allocated_cents == 600
        assert len(_FakeBillingManager.pools) == 2
        assert len(_FakeBillingManager.deliveries) == 1

    def test_lost_acknowledgement_reuses_allocations_after_other_days_consume_the_pool(self) -> None:
        grant = self._grant()
        self._spend("600", grant=grant)
        _FakeBillingManager.record_errors = [TimeoutError("lost acknowledgement")]
        with pytest.raises(TimeoutError):
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        original_items = deepcopy(_FakeBillingManager.deliveries[0]["items"])
        original = SignalRatedUsage.objects.for_team(self.team.id).get()
        assert original.reported_at is None
        self._spend("600", grant=grant, day=11)
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-11")
        grant.refresh_from_db()
        assert grant.billing_pool_allocated_cents == 1000
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert _FakeBillingManager.deliveries[-1]["items"] == original_items
        grant.refresh_from_db()
        original.refresh_from_db()
        assert grant.billing_pool_allocated_cents == 1000
        assert original.reported_at == _at(12)

    def test_transferred_trial_remains_free_without_drawing_on_the_old_customers_pool(self) -> None:
        grant = self._grant()
        report_signals_trial_grant.run(grant.team_id, str(grant.id))
        original_pool = _FakeBillingManager.pools[0]
        other_org = Organization.objects.create(name="Transferred project customer")
        self.team.organization = other_org
        self.team.save(update_fields=["organization"])
        self._spend("600", grant=grant)
        _FakeBillingManager.pools = []
        _FakeBillingManager.deliveries = []
        report_signals_rated_usage.run(str(other_org.id), "2026-06-10")
        pool = _FakeBillingManager.pools[0]
        item = _FakeBillingManager.deliveries[0]["items"][0]
        assert pool["grant_id"] != original_pool["grant_id"]
        assert pool["cents"] == 600
        assert item["cents"] == 600
        assert item["grants"] == [{"grant_id": pool["grant_id"], "cents": 600}]
        grant.refresh_from_db()
        assert grant.organization_id == self.organization.id
        assert grant.billing_pool_allocated_cents == 0
        assert {call["organization_id"] for call in _FakeBillingManager.pools} == {other_org.id}
        assert {call["organization_id"] for call in _FakeBillingManager.deliveries} == {other_org.id}

    def test_daily_sweep_repairs_grant_issuance_and_reports_trial_usage_before_usage_json_sync(self) -> None:
        grant = self._grant()
        self._spend("600", grant=grant, usage_billing=False)
        with (
            patch("products.signals.backend.rated_usage_tasks.report_signals_trial_grant.delay") as pools,
            patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as usage,
        ):
            enqueue_signals_rated_usage.run()
        pools.assert_called_once_with(grant.team_id, str(grant.id))
        usage.assert_called_once_with(str(self.organization.id), "2026-06-10")

    def test_direct_report_matches_meter_and_skips_acknowledged_delivery(self) -> None:
        self._spend("1.49")
        self._spend("1.49")
        self._spend("50", exempt=True)
        self._spend("60", day=9)
        self._spend("70", day=11)
        other_org = Organization.objects.create(name="Another organization", usage=self.organization.usage)
        other_team = Team.objects.create(organization=other_org)
        self._spend("80", team=other_team)

        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert SignalRatedUsage.objects.for_team(self.team.id).get().reported_at == _at(12)

        expected_items = [{"team_id": self.team.id, "product": "inbox_usage", "day": "2026-06-10", "cents": 3}]
        assert dict(get_signals_spend_billing_credits_by_team(_at(10, 0), _at(11, 0), self.organization.id)) == {
            self.team.id: 3
        }
        assert _FakeBillingManager.deliveries == [{"organization_id": self.organization.id, "items": expected_items}]

    @parameterized.expand([("complete", False), ("second_batch_fails", True)])
    def test_report_respects_the_endpoint_batch_limit(self, _name: str, second_batch_fails: bool) -> None:
        teams = Team.objects.bulk_create(
            [Team(organization=self.organization, project=self.team.project) for _ in range(1001)]
        )
        SignalSpend.objects.unscoped().bulk_create(
            [
                SignalSpend(
                    team=team,
                    signal_id=uuid4(),
                    kind=SignalSpend.Kind.AD_HOC,
                    spend=1,
                    finalized_at=_at(10),
                    usage_billing=True,
                )
                for team in teams
            ]
        )
        _FakeBillingManager.record_errors = [
            None,
            TimeoutError("synthetic failure of the second batch") if second_batch_fails else None,
        ]
        with pytest.raises(TimeoutError) if second_batch_fails else nullcontext():
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert [len(call["items"]) for call in _FakeBillingManager.deliveries] == [1000, 1]
        assert {item["team_id"] for call in _FakeBillingManager.deliveries for item in call["items"]} == {
            team.id for team in teams
        }
        assert (
            SignalRatedUsage.objects.unscoped()
            .filter(organization_id=self.organization.id, reported_at__isnull=False)
            .count()
        ) == (1000 if second_batch_fails else 1001)

        _FakeBillingManager.deliveries = []
        report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert [len(call["items"]) for call in _FakeBillingManager.deliveries] == ([1] if second_batch_fails else [])
        assert (
            not SignalRatedUsage.objects.unscoped()
            .filter(organization_id=self.organization.id, reported_at__isnull=True)
            .exists()
        )

    def test_failed_delivery_raises_and_stays_unreported(self) -> None:
        self._spend("3")
        _FakeBillingManager.record_errors = [RuntimeError("delivery rejected")]
        with pytest.raises(RuntimeError, match="delivery rejected"):
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        assert SignalRatedUsage.objects.for_team(self.team.id).get().reported_at is None

    def test_sweep_retries_unacknowledged_usage_after_seven_days(self) -> None:
        self._spend("250")
        _FakeBillingManager.record_errors = [TimeoutError("synthetic timeout after acceptance")]
        with pytest.raises(TimeoutError):
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        original_items = deepcopy(_FakeBillingManager.deliveries[0]["items"])

        with time_machine.travel(_at(20), tick=False):
            with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
                enqueue_signals_rated_usage.run()
            enqueue.assert_called_once_with(str(self.organization.id), "2026-06-10")

            report_signals_rated_usage.run(*enqueue.call_args.args)
            assert _FakeBillingManager.deliveries[-1]["items"] == original_items
            assert SignalRatedUsage.objects.for_team(self.team.id).get().reported_at == _at(20)

            with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
                enqueue_signals_rated_usage.run()
            enqueue.assert_not_called()

    @parameterized.expand([("today", "2026-06-12"), ("future", "2026-06-13")])
    def test_open_days_are_rejected(self, _name: str, day: str) -> None:
        with pytest.raises(ValueError):
            report_signals_rated_usage.run(str(self.organization.id), day)
        assert _FakeBillingManager.pools == []
        assert _FakeBillingManager.deliveries == []

    def test_sweep_enqueues_only_recent_closed_days_with_metered_usage(self) -> None:
        self._spend("1")
        self._spend("2")
        self._spend("3", day=11)
        self._spend("4", day=12)
        self._spend("5", day=4)
        self._spend("6", day=8, exempt=True)
        self._spend("7", day=9, usage_billing=False)
        with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
            enqueue_signals_rated_usage.run()
        assert [call.args for call in enqueue.call_args_list] == [
            (str(self.organization.id), "2026-06-10"),
            (str(self.organization.id), "2026-06-11"),
        ]
        with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
            enqueue_signals_rated_usage.run(day=date(2026, 6, 10).isoformat())
        enqueue.assert_called_once_with(str(self.organization.id), "2026-06-10")

    @parameterized.expand([(True,), (False,)])
    def test_sweep_preserves_the_work_meter_after_a_plan_change(self, usage_billing: bool) -> None:
        self._spend("25", usage_billing=usage_billing)
        self.organization.usage = {"signals_spend_credits": {"usage": 0, "limit": 0}}
        self.organization.save(update_fields=["usage"])
        with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
            enqueue_signals_rated_usage.run()
        assert [call.args for call in enqueue.call_args_list] == (
            [(str(self.organization.id), "2026-06-10")] if usage_billing else []
        )

    @parameterized.expand([("successful_delivery", False), ("lost_acknowledgment", True)])
    def test_project_move_does_not_change_the_customer_on_replay(self, _name: str, lost_acknowledgment: bool) -> None:
        self._spend("250")
        if lost_acknowledgment:
            _FakeBillingManager.record_errors = [TimeoutError("synthetic timeout after acceptance")]
            with pytest.raises(TimeoutError):
                report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        else:
            report_signals_rated_usage.run(str(self.organization.id), "2026-06-10")
        original_items = deepcopy(_FakeBillingManager.deliveries[0]["items"])
        other_org = Organization.objects.create(name="Destination", usage=self.organization.usage)
        Team.objects.filter(id=self.team.id).update(organization=other_org)
        _FakeBillingManager.deliveries = []
        with patch("products.signals.backend.rated_usage_tasks.report_signals_rated_usage.delay") as enqueue:
            enqueue_signals_rated_usage.run(day="2026-06-10")
        assert {call.args[0] for call in enqueue.call_args_list} == {str(self.organization.id), str(other_org.id)}
        for call in enqueue.call_args_list:
            report_signals_rated_usage.run(*call.args)
        if not lost_acknowledgment:
            assert _FakeBillingManager.deliveries == []
            return
        assert len(_FakeBillingManager.deliveries) == 1
        assert _FakeBillingManager.deliveries[0]["items"] == original_items
        assert _FakeBillingManager.deliveries[0]["organization_id"] == self.organization.id
