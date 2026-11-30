from posthog.api.routing import RouterRegistry
from posthog.settings import EE_AVAILABLE


def register_routes(routers: RouterRegistry) -> None:
    # Billing alerts evaluate spend through the ee/billing manager, so a non-EE install serves none of
    # these routes.
    if not EE_AVAILABLE:
        return

    from products.billing_alerts.backend.presentation.views import BillingAlertViewSet  # noqa: PLC0415

    routers.organizations.register(
        r"billing/alerts",
        BillingAlertViewSet,
        "organization_billing_alerts",
        ["organization_id"],
    )
