from urllib.parse import urlparse

from django.conf import settings
from django.http import HttpRequest, HttpResponse

import structlog

logger = structlog.get_logger(__name__)

CORS_ALLOWED_TRACING_HEADERS = (
    "traceparent",
    "request-id",
    "request-context",
    "x-amzn-trace-id",
    "x-cloud-trace-context",
    "Sentry-Trace",
    "Baggage",
    "x-highlight-request",
    "x-datadome-clientid",
    "x-datadog-origin",
    "x-datadog-trace-id",
    "x-datadog-parent-id",
    "x-datadog-sampling-priority",
    "x-datadog-tags",
    "x-posthog-token",
    "x-conversations-token",
    "x-b3-sampled",
    "x-b3-spanid",
    "x-b3-traceid",
    "x-b3-parentspanid",
    "b3",
)

# Origins this checkout serves in local development, kept only so the monitoring line below does not
# flag them. The configured SITE_URL origin is added at call time; there is no hosted set to know.
KNOWN_ORIGINS = {
    "localhost:8000",
    "localhost:8010",
}


def cors_response(request: HttpRequest, response: HttpResponse) -> HttpResponse:
    """
    Returns a HttpResponse with CORS headers set to allow all origins.
    Only use this for endpoints that get called by the PostHog JS SDK.
    """
    if not request.headers.get("origin"):
        return response
    url = urlparse(request.headers["origin"])
    if url.netloc == "":
        response["Access-Control-Allow-Origin"] = "*"
        logger.info("cors_empty_netloc", path=request.path, method=request.method)
    else:
        response["Access-Control-Allow-Origin"] = f"{url.scheme}://{url.netloc}"
        # Log unknown origins for monitoring
        site_origin = urlparse(settings.SITE_URL).netloc
        if url.netloc not in KNOWN_ORIGINS and url.netloc != site_origin:
            logger.info(
                "cors_unknown_origin",
                origin=url.netloc,
                path=request.path,
                method=request.method,
                referer=request.headers.get("referer"),
                user_agent=request.headers.get("user-agent"),
            )

    response["Access-Control-Allow-Credentials"] = "true"
    response["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"

    # Handle headers that sentry randomly sends for every request.
    # Would cause a CORS failure otherwise.
    # specified here to override the default added by the cors headers package in web.py
    allow_headers = request.headers.get("access-control-request-headers", "").split(",")
    allow_headers = [header for header in allow_headers if header in CORS_ALLOWED_TRACING_HEADERS]

    response["Access-Control-Allow-Headers"] = "X-Requested-With,Content-Type" + (
        "," + ",".join(allow_headers) if len(allow_headers) > 0 else ""
    )
    response["Vary"] = "Origin"
    return response
