import os
from typing import Any, Optional

from django.conf import settings

from posthog.run_mode import RunMode, derive_run_mode

is_cloud_cached: Optional[bool] = None
is_instance_licensed_cached: Optional[bool] = None
instance_license_cached: Optional[Any] = None


def _run_mode() -> RunMode:
    """Resolve the run mode from `django.conf.settings`, so `override_settings` applies.

    `posthog.run_mode.run_mode` reads the `posthog.settings` module instead, which is what
    ClickHouse migrations and their `mock.patch`-based tests need. Both spell the mapping
    with `derive_run_mode`; only the settings object they read differs.
    """
    return derive_run_mode(settings.CLOUD_DEPLOYMENT, settings.DEBUG)


# Keep this in sync with isCloud() in nodejs/src/common/utils/env-utils.ts.
# "dev" refers to the hosted development environment, not local development (which is "local").
def is_cloud() -> bool:
    return _run_mode().is_cloud


def is_dev_mode() -> bool:
    return bool(settings.DEBUG)


def is_hobby() -> bool:
    """Self-hosted install: neither cloud nor local dev. Mirrors `isHobby` in preflightLogic."""
    return _run_mode().is_hobby


def is_ci() -> bool:
    return os.environ.get("GITHUB_ACTIONS") is not None


def get_cached_instance_license() -> Optional[Any]:
    return None


# NOTE: This is purely for testing purposes
def TEST_clear_instance_license_cache(
    is_instance_licensed: Optional[bool] = None, instance_license: Optional[Any] = None
):
    global instance_license_cached
    instance_license_cached = instance_license
    global is_instance_licensed_cached
    is_instance_licensed_cached = is_instance_licensed


def get_api_host():
    return settings.SITE_URL
