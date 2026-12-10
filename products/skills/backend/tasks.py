from django.conf import settings

from celery import shared_task
from structlog import get_logger

from posthog.scoping_audit import skip_team_scope_audit

from products.skills.backend.api.community_skill_sync import sync_community_skills_from_github

logger = get_logger(__name__)


@shared_task(ignore_result=True)
@skip_team_scope_audit
def sync_community_skills() -> None:
    """Reconcile the local community-skills catalog with the configured registry.

    Operates on the instance-global CommunitySkill catalog (no team scope), so the team-scope
    audit is intentionally skipped. An unconfigured instance has nothing to sync.
    """
    registry_url = settings.COMMUNITY_SKILLS_REGISTRY_URL
    if not registry_url:
        return
    try:
        result = sync_community_skills_from_github(registry_url)
    except Exception:
        logger.exception("community_skills_sync_failed")
        raise
    logger.info("community_skills_sync_complete", **result)
