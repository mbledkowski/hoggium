import structlog
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, viewsets

from posthog.api.routing import TeamAndOrgViewSetMixin
from posthog.api.shared import UserBasicSerializer
from posthog.integrations import CrossTeamFilter, IntegrationManager, IntegrationNotFound
from posthog.models.organization_integration import OrganizationIntegration
from posthog.models.team import Team
from posthog.permissions import OrganizationAdminWritePermissions

logger = structlog.get_logger(__name__)


class OrganizationIntegrationSerializer(serializers.ModelSerializer):
    """Serializer for organization-level integrations."""

    created_by = UserBasicSerializer(read_only=True)

    class Meta:
        model = OrganizationIntegration
        fields = [
            "id",
            "kind",
            "integration_id",
            "config",
            "created_at",
            "updated_at",
            "created_by",
        ]
        read_only_fields = fields


@extend_schema(extensions={"x-product": "integrations"})
class OrganizationIntegrationViewSet(
    TeamAndOrgViewSetMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """
    ViewSet for organization-level integrations.

    Provides access to integrations that are scoped to the entire organization
    (vs. project-level integrations). Examples include Vercel, AWS Marketplace, etc.

    Creation is handled by the integration installation flows
    (e.g., Vercel marketplace installation). Users can disconnect integrations
    via the DELETE endpoint.
    """

    scope_object = "organization_integration"
    queryset = OrganizationIntegration.objects.select_related("created_by").all()
    serializer_class = OrganizationIntegrationSerializer
    permission_classes = [OrganizationAdminWritePermissions]

    def perform_destroy(self, instance: OrganizationIntegration) -> None:
        team_integrations_deleted = 0
        org_team_ids = Team.objects.filter(organization_id=instance.organization_id).values_list("id", flat=True)
        for resource in IntegrationManager.vercel.oauth.list_across_teams(
            CrossTeamFilter(team_ids=tuple(org_team_ids))
        ):
            try:
                IntegrationManager.vercel.oauth.delete(resource.team_id, resource.id, ignore_usages=True)
            except IntegrationNotFound:
                continue  # Another request deleted the resource after the list.
            team_integrations_deleted += 1

        logger.info(
            "organization_integration.deleted",
            organization_id=str(instance.organization_id),
            integration_id=instance.integration_id,
            kind=instance.kind,
            team_integrations_deleted=team_integrations_deleted,
        )
        instance.delete()
