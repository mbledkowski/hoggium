from django.conf import settings


def dagster_run_url(run_id: str) -> str | None:
    """Link to a Dagster run, or None when no Dagster domain is configured."""
    if settings.DAGSTER_DOMAIN:
        return f"https://{settings.DAGSTER_DOMAIN}/runs/{run_id}"
    return None
