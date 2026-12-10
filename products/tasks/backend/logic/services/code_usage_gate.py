import logging
from typing import TYPE_CHECKING, Any, cast
from uuid import UUID

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from posthog.auth import OAuthAccessTokenAuthentication
from posthog.permissions import get_authenticator_scopes
from posthog.temporal.oauth import SANDBOX_OAUTH_APP_CLIENT_IDS

from products.tasks.backend.access import (
    DesktopAccessResolutionError,
    get_desktop_access_decision,
    get_posthog_ai_access_decision,
)
from products.tasks.backend.facade.contracts import DesktopAccessReason
from products.tasks.backend.logic.services.compute_quota import (
    AI_CREDITS_DENIAL_CODE,
    COMPUTE_QUOTA_DENIAL_CODE,
    ORGANIZATION_DEACTIVATED_DENIAL_CODE,
    organization_deactivated,
)
from products.tasks.backend.metrics import observe_code_usage_gate_check
from products.tasks.backend.models import Task
from products.tasks.backend.presentation.serializers import TaskRunErrorResponseSerializer

if TYPE_CHECKING:
    from posthog.models import Organization, User

logger = logging.getLogger(__name__)


def _billing_limit_response(code: str, error: str) -> Response:
    return Response(
        TaskRunErrorResponseSerializer({"type": "billing_limit", "code": code, "error": error}).data,
        status=status.HTTP_429_TOO_MANY_REQUESTS,
    )


def organization_deactivated_response() -> Response:
    return _billing_limit_response(
        ORGANIZATION_DEACTIVATED_DENIAL_CODE,
        "Your organization has been deactivated. Contact your administrator if you think this is a mistake.",
    )


def compute_quota_limit_response(reason: str = COMPUTE_QUOTA_DENIAL_CODE) -> Response:
    if reason == ORGANIZATION_DEACTIVATED_DENIAL_CODE:
        return organization_deactivated_response()
    if reason == AI_CREDITS_DENIAL_CODE:
        return _billing_limit_response(AI_CREDITS_DENIAL_CODE, "Your organization reached its Hoggium AI usage limit.")
    return _billing_limit_response(
        COMPUTE_QUOTA_DENIAL_CODE,
        "Your organization reached its Hoggium Desktop usage limit.",
    )


def _task_bound_internal_run(request: Request, task_id: str | UUID | None) -> bool:
    authenticator = getattr(request, "successful_authenticator", None)
    authenticator_scopes = get_authenticator_scopes(authenticator) or []
    if "internal_run:read" not in authenticator_scopes or task_id is None:
        return False
    if not isinstance(authenticator, OAuthAccessTokenAuthentication):
        return False

    access_token = authenticator.access_token
    application = access_token.application
    if application is None or application.client_id not in SANDBOX_OAUTH_APP_CLIENT_IDS:
        return False

    try:
        parsed_task_id = UUID(str(task_id))
    except ValueError:
        return False
    return access_token.sandbox_task_id == parsed_task_id


def code_access_required_response(
    request: Request,
    organization: "Organization",
    *,
    task_id: str | UUID | None = None,
    origin_product: str | None = None,
    posthog_ai_task_id: str | UUID | None = None,
    fail_open_on_resolution_error: bool = False,
) -> Response | None:
    """Hoggium AI tasks take the Hoggium AI 2.0 decision in place of the Desktop check. Every other task takes
    the Desktop check. Pass `origin_product` when no task exists yet.

    `posthog_ai_task_id` names the task without the sandbox-token exemption that a `task_id` gives, for a
    caller whose sandbox token must not skip the check."""
    if _task_bound_internal_run(request, task_id):
        return None
    if _is_posthog_ai_task(organization, task_id or posthog_ai_task_id, origin_product):
        # The 2.0 decision already applies the funding rules to beta orgs, and it never refuses a grandfathered
        # user, so the Desktop rules would only break a 2.0 the UI shows as available.
        return _posthog_ai_access_required_response(request, organization)
    return _desktop_access_required_response(request, organization, fail_open_on_resolution_error)


def _is_posthog_ai_task(organization: "Organization", task_id: str | UUID | None, origin_product: str | None) -> bool:
    if origin_product is None and task_id is not None:
        origin_product = (
            Task.objects.filter(id=task_id, team__organization_id=organization.id)
            .values_list("origin_product", flat=True)
            .first()
        )
    return origin_product == Task.OriginProduct.POSTHOG_AI


def _desktop_access_required_response(
    request: Request, organization: "Organization", fail_open_on_resolution_error: bool
) -> Response | None:
    try:
        decision = get_desktop_access_decision(cast("User", request.user), organization)
    except DesktopAccessResolutionError:
        logger.warning(
            "desktop_access_resolution_failed",
            extra={"organization_id": organization.id, "fail_open": fail_open_on_resolution_error},
        )
        if fail_open_on_resolution_error:
            return None
        return Response(
            TaskRunErrorResponseSerializer(
                {
                    "type": "service_unavailable",
                    "code": "desktop_access_unavailable",
                    "error": "We couldn't verify Hoggium Desktop access. Try again.",
                }
            ).data,
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    if decision.allowed:
        return None

    messages = {
        DesktopAccessReason.STARTUP_PLAN: (
            "Hoggium Desktop isn't available for Startup or YC program organizations. "
            "Select another organization to continue."
        ),
        DesktopAccessReason.PREPAID_CREDITS: (
            "Hoggium Desktop isn't available while this organization has prepaid credits. "
            "Select another organization to continue."
        ),
    }
    reason = decision.reason
    error_message = (
        messages[reason] if reason is not None else "Hoggium Desktop access is required to run tasks in the cloud."
    )
    payload: dict[str, Any] = {
        "type": "permission_denied",
        "code": "code_access_required",
        "error": error_message,
    }
    if reason is not None:
        payload["reason"] = reason.value
    return Response(
        TaskRunErrorResponseSerializer(payload).data,
        status=status.HTTP_403_FORBIDDEN,
    )


def _posthog_ai_access_required_response(request: Request, organization: "Organization") -> Response | None:
    if get_posthog_ai_access_decision(cast("User", request.user), organization).allowed:
        return None
    return Response(
        TaskRunErrorResponseSerializer(
            {
                "type": "permission_denied",
                "code": "task_unavailable",
                "error": "This task isn't available to you.",
            }
        ).data,
        status=status.HTTP_403_FORBIDDEN,
    )


def usage_limit_response(user, team_id: int) -> Response | None:
    """Return a 429 when the team's organization is deactivated, else None.

    The cost backstop on cloud runs, applied on top of the entitlement gate above. This build
    has no cloud credit limiter, so deactivation is the only rule here.
    """
    if organization_deactivated(team_id):
        observe_code_usage_gate_check(outcome="org_deactivated")
        return organization_deactivated_response()
    return None
