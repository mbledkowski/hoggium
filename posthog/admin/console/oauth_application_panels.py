import datetime
from urllib.parse import urlencode

from django import forms
from django.contrib import messages
from django.db.models import Model
from django.http import HttpRequest
from django.urls import reverse

from posthog.admin.console.panels import Fact, Operation, Owner, Panel, ReasonForm, Tone
from posthog.admin.console.records import RECORD_TYPES
from posthog.admin.console.registry import console
from posthog.api.oauth.provisioning_review import partner_provisioning_status
from posthog.models.oauth import OAuthApplication, revoke_application_sessions
from posthog.models.oauth_provisioning import PROVISIONING_CAPABILITIES, UNLIMITED_OVERRIDE, PartnerTier
from posthog.models.oauth_provisioning_review import (
    CIMDProvisioningReview,
    PartnerProvisioningStatus,
    ProvisioningReviewStatus,
)

GROWTH = Owner(name="Growth", crest="growth")
OAUTH_APPLICATIONS_TOOL_KEY = "oauth-applications"
# `active` and `disabled` are the decision, which staff change with Accept and Block, not with the other capabilities.
DECISION_FLAGS = frozenset({"active", "disabled"})
CAPABILITIES = tuple(name for name in PROVISIONING_CAPABILITIES if name not in DECISION_FLAGS)
TIER_LABELS = {
    PartnerTier.PUBLIC: "Public client",
    PartnerTier.PUBLIC_ATTESTED: "Public client, attested organization",
    PartnerTier.JWKS: "Authenticated client",
    PartnerTier.JWKS_ATTESTED: "Authenticated client, attested organization",
}


def review_page_url(review: CIMDProvisioningReview) -> str:
    tool_url = reverse("admin_console_tool", kwargs={"tool_key": OAUTH_APPLICATIONS_TOOL_KEY})
    return f"{tool_url}?{urlencode({'review': str(review.pk)})}"


def _when(value: datetime.datetime | None) -> str:
    return value.strftime("%b %-d, %Y") if value else "-"


def _label(name: str) -> str:
    return name.replace("_", " ").capitalize().replace(" api ", " API ")


KIND_LABELS = {
    "cimd": "Registered itself with a metadata document (CIMD)",
    "dcr": "Registered itself (DCR)",
    "staff": "Created by staff",
}


def app_kind(app: OAuthApplication) -> str:
    """How the app came to exist, as a key of ``KIND_LABELS``."""
    if app.is_cimd_client:
        return "cimd"
    if app.is_dcr_client:
        return "dcr"
    return "staff"


def _authentication(app: OAuthApplication) -> str:
    if app.uses_private_key_jwt_auth:
        return "Signs with a private key"
    if app.uses_client_secret_auth:
        return "Client secret"
    return "Public client, PKCE only"


STATUS_TONES: dict[PartnerProvisioningStatus, Tone | None] = {
    PartnerProvisioningStatus.NOT_A_PARTNER: None,
    PartnerProvisioningStatus.IN_REVIEW: Tone.INFO,
    PartnerProvisioningStatus.WAITING_FOR_STAFF: Tone.WARNING,
    PartnerProvisioningStatus.CHANGES_REQUESTED: Tone.INFO,
    PartnerProvisioningStatus.DECLINED: Tone.WARNING,
    PartnerProvisioningStatus.ON: Tone.SUCCESS,
    PartnerProvisioningStatus.OFF: Tone.WARNING,
    PartnerProvisioningStatus.BLOCKED: Tone.DESTRUCTIVE,
}


def provisioning_status(app: OAuthApplication, review: CIMDProvisioningReview | None) -> tuple[str, Tone | None]:
    """Whether the app can provision right now, in a few words, for the app page and the list of apps."""
    status = partner_provisioning_status(app, review)
    if status != PartnerProvisioningStatus.BLOCKED and app.provisioning.active and app.needs_organization_link:
        return "Off until it links a Hoggium organization", Tone.WARNING
    if status == PartnerProvisioningStatus.ON and app.provisioning.disabled:
        return "On, though marked blocked", Tone.WARNING
    return str(status.label), STATUS_TONES[status]


def _provisioning_fact(app: OAuthApplication, review: CIMDProvisioningReview | None) -> Fact:
    label, tone = provisioning_status(app, review)
    if partner_provisioning_status(app, review) == PartnerProvisioningStatus.BLOCKED:
        label = f"{label}. Registering again does not lift it."
    return Fact(label="Provisioning", value=label, tone=tone)


def _rate_limits_summary(app: OAuthApplication) -> str:
    limits = app.provisioning.rate_limits
    if not limits:
        return "The tier's defaults"
    return ", ".join(
        f"{_label(endpoint)}: {'unlimited' if value == UNLIMITED_OVERRIDE else f'{value}/hour'}"
        for endpoint, value in sorted(limits.items())
    )


def sign_out_connections(request: HttpRequest, obj: Model, form: forms.Form | None) -> None:
    assert isinstance(obj, OAuthApplication)
    revoke_application_sessions(obj)
    messages.success(request, f"Signed out every connection of {obj.name}.")


@console.register_panel
class OAuthApplicationOverviewPanel(Panel):
    record = "oauth-application"
    key = "overview"
    title = "Overview"
    owner = GROWTH
    order = 10
    operation_keys = frozenset({"sign-out"})

    def facts(self, obj: Model) -> list[Fact]:
        assert isinstance(obj, OAuthApplication)
        facts = [
            Fact(label="Client ID", value=obj.client_id, mono=True),
            Fact(label="Kind", value=KIND_LABELS[app_kind(obj)]),
            Fact(label="Authentication", value=_authentication(obj)),
            Fact(label="Created", value=_when(obj.created)),
        ]
        if obj.organization is not None:
            facts.append(
                Fact(
                    label="Organization",
                    value=obj.organization.name,
                    href=RECORD_TYPES["organization"].url(obj.organization),
                )
            )
        elif obj.organization_link_issuer:
            facts.append(
                Fact(label="Organization", value=f"Linked to an organization at {obj.organization_link_issuer}")
            )
        if obj.is_verified:
            facts.append(Fact(label="Verified", value="Yes", tone=Tone.SUCCESS))
        if obj.is_first_party:
            facts.append(Fact(label="First party", value="Yes", tone=Tone.INFO))
        if obj.sessions_revoked_at:
            facts.append(Fact(label="Connections last signed out", value=_when(obj.sessions_revoked_at)))
        return facts

    def operations(self, obj: Model) -> list[Operation]:
        return [
            Operation(
                key="sign-out",
                label="Sign out every connection",
                handler=sign_out_connections,
                danger=True,
                form_class=ReasonForm,
                description=(
                    "Deletes every access token and revokes every refresh token of the app, for all users: CLI, MCP "
                    "and partner integrations."
                ),
                undo_hint="This cannot be undone. Each user connects the app again.",
            )
        ]


@console.register_panel
class OAuthApplicationProvisioningPanel(Panel):
    record = "oauth-application"
    key = "provisioning"
    title = "Provisioning partner"
    owner = GROWTH
    order = 20

    def facts(self, obj: Model) -> list[Fact]:
        assert isinstance(obj, OAuthApplication)
        review = getattr(obj, "provisioning_review", None)
        if not obj.is_provisioning_partner and review is None:
            return [Fact(label="Provisioning", value="Not a partner")]
        facts = [_provisioning_fact(obj, review)]
        if partner_provisioning_status(obj, review) == PartnerProvisioningStatus.WAITING_FOR_STAFF:
            facts.append(
                Fact(
                    label="Next step",
                    value="Read the provisioning review.",
                )
            )
        if review is not None:
            status = ProvisioningReviewStatus(review.status)
            facts.append(
                Fact(
                    label="Review",
                    value=f"{status.label}: {review.reason}" if review.reason else status.label,
                    href=review_page_url(review),
                )
            )
        config = obj.provisioning
        granted = [_label(name) for name in CAPABILITIES if getattr(config, name)]
        facts.append(Fact(label="Capabilities", value=", ".join(granted) if granted else "None"))
        facts.append(Fact(label="Tier", value=TIER_LABELS[obj.partner_tier]))
        facts.append(Fact(label="Rate limits", value=_rate_limits_summary(obj)))
        if obj.cannot_meet_provisioning_signature:
            facts.append(
                Fact(
                    label="Signing",
                    value="Has no key to sign with, so every partner request is refused",
                    tone=Tone.DESTRUCTIVE,
                )
            )
        return facts
