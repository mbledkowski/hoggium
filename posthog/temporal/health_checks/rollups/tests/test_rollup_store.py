import datetime as dt

import pytest
import time_machine
from posthog.test.base import BaseTest, ClickhouseTestMixin, _create_event, flush_persons_and_events
from unittest.mock import patch

from django.core.cache import cache

from posthog.models.health_issue import HealthIssue
from posthog.models.team import Team
from posthog.temporal.health_checks.processing import _process_batch_detection
from posthog.temporal.health_checks.rollups import store
from posthog.temporal.health_checks.rollups.runner import RollupDay, RollupDayRefused, run_rollup_day
from posthog.temporal.health_checks.rollups.store import delete_days_before, delete_rollup_rows_for_teams

from products.growth.backend.models import SdkVersionsDaily
from products.growth.backend.sdk_version_rollup import SdkVersionsDailyRollup
from products.growth.backend.temporal.health_checks.sdk_outdated import SdkOutdatedCheck

YESTERDAY = dt.date(2026, 10, 28)
NOON_YESTERDAY = dt.datetime.combine(YESTERDAY, dt.time(12), tzinfo=dt.UTC)


def _sdk_row(team_id: int, day: dt.date, event_count: int = 1) -> SdkVersionsDaily:
    return SdkVersionsDaily(
        team_id=team_id,
        day=day,
        lib="web",
        lib_version="1.0.0",
        event_count=event_count,
        max_timestamp=dt.datetime.combine(day, dt.time(12), tzinfo=dt.UTC),
    )


@time_machine.travel("2026-10-29T12:00:00Z", tick=False)
class TestRollupFillAndPublish(ClickhouseTestMixin, BaseTest):
    def setUp(self) -> None:
        super().setUp()
        cache.clear()

    def _capture_sdk_events(self, team: Team, events: list[tuple[str, str]], timestamp: dt.datetime) -> None:
        for lib, version in events:
            _create_event(
                team=team,
                event="$pageview",
                distinct_id="user",
                timestamp=timestamp,
                properties={"$lib": lib, "$lib_version": version},
            )

    def test_refused_day_keeps_the_published_rows(self) -> None:
        SdkVersionsDaily.objects.unscoped().bulk_create([_sdk_row(self.team.id, YESTERDAY, event_count=9)])

        with pytest.raises(RollupDayRefused, match="no rows"):
            run_rollup_day(SdkVersionsDailyRollup, RollupDay(day=YESTERDAY, mode="publish"))

        assert list(SdkVersionsDaily.objects.for_team(self.team.id).values_list("event_count", flat=True)) == [9]

    def test_day_over_the_row_cap_is_refused_even_when_forced(self) -> None:
        self._capture_sdk_events(self.team, [("web", "1.0.0"), ("web", "1.1.0"), ("web", "1.2.0")], NOON_YESTERDAY)
        flush_persons_and_events()

        with (
            patch.object(SdkVersionsDailyRollup, "max_rows_per_day", 1),
            pytest.raises(RollupDayRefused, match="more than 1 rows"),
        ):
            run_rollup_day(SdkVersionsDailyRollup, RollupDay(day=YESTERDAY, mode="publish"), force=True)

        assert not SdkVersionsDaily.objects.for_team(self.team.id).exists()

    @patch.object(store, "DELETE_BATCH_SIZE", 2)
    def test_batched_deletes_remove_every_matching_row(self) -> None:
        other_team_id = self.team.id + 1
        SdkVersionsDaily.objects.unscoped().bulk_create(
            [_sdk_row(self.team.id, YESTERDAY - dt.timedelta(days=offset)) for offset in range(15)]
            + [_sdk_row(other_team_id, YESTERDAY)]
        )

        assert delete_days_before(SdkVersionsDailyRollup, YESTERDAY - dt.timedelta(days=9)) == 5
        assert SdkVersionsDaily.objects.for_team(self.team.id).count() == 10

        assert delete_rollup_rows_for_teams(SdkVersionsDaily, [self.team.id]) == 10
        assert SdkVersionsDaily.objects.unscoped().count() == 1

    def test_check_skips_the_batch_and_keeps_issues_when_the_rollup_is_stale(self) -> None:
        issue = HealthIssue.objects.create(
            team=self.team,
            kind=SdkOutdatedCheck.kind,
            severity=HealthIssue.Severity.WARNING,
            payload={"sdk_name": "web"},
            unique_hash=HealthIssue.compute_unique_hash(SdkOutdatedCheck.kind, {"sdk_name": "web"}, ["sdk_name"]),
        )
        SdkVersionsDaily.objects.unscoped().bulk_create(
            [_sdk_row(self.team.id, YESTERDAY - dt.timedelta(days=offset)) for offset in range(2, 10)]
        )

        result = _process_batch_detection([self.team.id], SdkOutdatedCheck.kind, SdkOutdatedCheck().detect)

        assert result.teams_skipped == 1
        issue.refresh_from_db()
        assert issue.status == HealthIssue.Status.ACTIVE
