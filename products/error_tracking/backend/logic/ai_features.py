"""Whether an error tracking AI feature may run for a team now.

Check the flag with `ai_feature_flag_enabled` first. It reads no database, so a team outside the flag costs nothing
more. `ai_feature_blocked` then reads Postgres and Redis.
"""

from enum import StrEnum

from posthog.dataclasses import frozen
from posthog.models import Team

from products.error_tracking.backend.logic.team_flags import team_flag_enabled
from products.error_tracking.backend.models import ErrorTrackingSettings


class AIFeatureBlock(StrEnum):
    SETTING_OFF = "setting_off"
    AI_NOT_APPROVED = "ai_not_approved"
    OUT_OF_CREDITS = "out_of_credits"


@frozen
class AIFeature:
    flag: str
    settings_field: str


def ai_feature_flag_enabled(feature: AIFeature, team_id: int) -> bool:
    return team_flag_enabled(feature.flag, team_id)


def ai_feature_setting_on(feature: AIFeature, team_id: int) -> bool:
    return ErrorTrackingSettings.objects.filter(team_id=team_id, **{feature.settings_field: True}).exists()


def is_ai_data_processing_approved(team_id: int) -> bool:
    """Fail closed when the team or its organization is missing."""
    return bool(
        Team.objects.filter(id=team_id).values_list("organization__is_ai_data_processing_approved", flat=True).first()
    )


def ai_feature_blocked(feature: AIFeature, team_id: int) -> AIFeatureBlock | None:
    """The reason the feature may not run now for a team whose flag is on, or None when it may."""
    enabled = (
        ErrorTrackingSettings.objects.filter(team_id=team_id, **{feature.settings_field: True})
        .values_list("team__organization__is_ai_data_processing_approved", flat=True)
        .first()
    )
    if enabled is None:
        return AIFeatureBlock.SETTING_OFF
    if not enabled:
        return AIFeatureBlock.AI_NOT_APPROVED
    return None
