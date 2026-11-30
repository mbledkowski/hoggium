from posthog.api.routing import RouterRegistry
from posthog.settings import EE_AVAILABLE

from products.growth.backend.api.ai_enrichment import AIEnrichmentViewSet
from products.growth.backend.api.identity_matching import IdentityMatchingLinkViewSet
from products.growth.backend.api.product_push import ProductPushCampaignViewSet
from products.growth.backend.presentation.views.scoring import ScoringViewSet


def register_routes(routers: RouterRegistry) -> None:
    routers.projects.register(
        r"identity_matching_links", IdentityMatchingLinkViewSet, "project_identity_matching_links", ["team_id"]
    )
    routers.organizations.register(
        r"product_push_campaign",
        ProductPushCampaignViewSet,
        "organization_product_push_campaign",
        ["organization_id"],
    )
    # Staff-only, unscoped: prompt configs are instance-global, not team/org scoped.
    routers.root.register(r"growth_ai_enrichment", AIEnrichmentViewSet, "growth_ai_enrichment")
    routers.root.register(r"growth_enrichment_scoring", ScoringViewSet, "growth_enrichment_scoring")
    # Unauthenticated, unscoped: called by a realtime destination via shared-secret header. It dispatches the
    # signup enrichment Temporal workflow, whose Harmonic provider imports ee/billing, so only EE installs
    # serve it. The other growth routes above do not need EE.
    if EE_AVAILABLE:
        from products.growth.backend.presentation.views.rescore import (  # noqa: PLC0415 — imports ee/, which a non-EE install does not ship
            GrowthEnrichmentViewSet,
        )

        routers.root.register(r"growth_enrichment", GrowthEnrichmentViewSet, "growth_enrichment")
