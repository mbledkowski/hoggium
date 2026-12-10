from urllib.parse import urlsplit

from django.conf import settings

from posthog.settings.utils import get_from_env

# Only the Compose hostname receives the bundled renderer's credential.
BROWSERLESS_CDP_URL: str = get_from_env("BROWSERLESS_CDP_URL", "")
BROWSERLESS_TOKEN: str = get_from_env(
    "BROWSERLESS_TOKEN",
    get_from_env("PAGE_RENDERER_TOKEN", "")
    if BROWSERLESS_CDP_URL in {"ws://page-export:3000", "ws://127.0.0.1:3007"}
    else "",
)
PAGE_EXPORT_SITE_URL: str = get_from_env("PAGE_EXPORT_SITE_URL", "")
BROWSERLESS_SESSION_TIMEOUT_MS: int = get_from_env("BROWSERLESS_SESSION_TIMEOUT_MS", 180000, type_cast=int)
BROWSERLESS_CONNECT_TIMEOUT_MS: int = get_from_env("BROWSERLESS_CONNECT_TIMEOUT_MS", 30000, type_cast=int)
SUBSCRIPTION_BATCH_RENDER_CHUNK_SIZE: int = get_from_env("SUBSCRIPTION_BATCH_RENDER_CHUNK_SIZE", 10, type_cast=int)


def _renderer_url_configured(url: str) -> bool:
    # Mirrors the heatmap task's URL parsing: strip an inline comment a bash-sourced .env left behind,
    # then require a hostname the renderer actually names.
    base_url = url.split("#", 1)[0].strip()
    return bool(urlsplit(base_url).hostname) if base_url else False


def is_image_export_available() -> bool:
    """Whether this instance can render image exports.

    Read at call time, not import time, so a deployment change or ``override_settings`` is honoured.
    """
    return _renderer_url_configured(settings.BROWSERLESS_CDP_URL)


def is_heatmap_screenshot_available() -> bool:
    """Whether this instance can server-render heatmap screenshots."""
    return _renderer_url_configured(settings.HEATMAP_BROWSERLESS_URL)
