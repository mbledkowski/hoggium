from posthog.temporal.health_checks.rollups.store import delete_rollup_rows_for_teams

from products.growth.backend.models import SdkVersionsDaily


def delete_sdk_version_rollups_for_teams(team_ids: list[int]) -> None:
    """Remove the SDK version rollup rows of the given environments. Called from team deletion."""
    delete_rollup_rows_for_teams(SdkVersionsDaily, team_ids)
