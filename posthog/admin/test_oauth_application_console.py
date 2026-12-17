from posthog.test.base import BaseTest

from posthog.api.oauth.provisioning_review import PartnerDecisionRefused, decide_partner
from posthog.models.oauth import OAuthApplication
from posthog.models.oauth_provisioning import ProvisioningConfig
from posthog.models.oauth_provisioning_review import CIMDProvisioningReview, ProvisioningReviewStatus


class TestOAuthApplicationConsole(BaseTest):
    def setUp(self) -> None:
        super().setUp()
        self.user.is_staff = True
        self.user.save()
        self.client.force_login(self.user)

    def _app(
        self,
        *,
        is_partner: bool = True,
        config: ProvisioningConfig | None = None,
        client_type: str = OAuthApplication.CLIENT_PUBLIC,
        jwks_uri: str | None = None,
    ) -> OAuthApplication:
        return OAuthApplication.objects.create(
            name="Example",
            client_id="https://app.example.com/client.json",
            is_cimd_client=True,
            organization=self.organization,
            client_secret="",
            client_type=client_type,
            jwks_uri=jwks_uri,
            authorization_grant_type=OAuthApplication.GRANT_AUTHORIZATION_CODE,
            redirect_uris="https://app.example.com/callback",
            algorithm="RS256",
            is_provisioning_partner=is_partner,
            _provisioning_config=(config or ProvisioningConfig(can_provision_resources=True)).model_dump(mode="json"),
        )

    def _post(self, app: OAuthApplication, operation: str, data: dict):
        return self.client.post(f"/admin/console/oauth-applications/{app.pk}/{operation}/", data)

    def test_asking_a_partner_blocked_meanwhile_for_changes_keeps_the_block(self) -> None:
        app = self._app(config=ProvisioningConfig(disabled=True))
        CIMDProvisioningReview.objects.create(
            application=app, domain="example.com", status=ProvisioningReviewStatus.REJECTED
        )

        with self.assertRaises(PartnerDecisionRefused):
            decide_partner(
                app,
                decision=ProvisioningReviewStatus.CHANGES_REQUESTED,
                reason="Staff: Unclear product",
                partner_message="Add a homepage.",
            )

        app.refresh_from_db()
        assert app.provisioning.disabled is True
        assert CIMDProvisioningReview.objects.get(application=app).status == ProvisioningReviewStatus.REJECTED

    def test_sign_out_every_connection(self) -> None:
        app = self._app()

        response = self._post(app, "overview/sign-out", {"reason": "Leaked refresh token"})

        assert response.status_code == 302, response.content
        app.refresh_from_db()
        assert app.sessions_revoked_at is not None
