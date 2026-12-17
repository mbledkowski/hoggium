from django import forms
from django.contrib import messages
from django.db.models import Model
from django.http import HttpRequest, HttpResponse

import structlog

from posthog.admin.console.organization_tools import DeactivationReasonForm, deactivate_organizations
from posthog.admin.console.panels import Fact, Operation, Owner, Panel, Tone
from posthog.admin.console.registry import console
from posthog.models.organization import Organization

logger = structlog.get_logger(__name__)

BILLING = Owner(name="Billing", crest="billing", staff_group="Billing Team")


def deactivate_organization(request: HttpRequest, obj: Model, form: forms.Form | None) -> HttpResponse | None:
    assert isinstance(obj, Organization) and form is not None
    if deactivate_organizations([obj.id], form.cleaned_data["resolved_reason"]):
        messages.success(request, f"Deactivated '{obj.name}'.")
    else:
        messages.warning(request, f"'{obj.name}' was already inactive. Its reason did not change.")
    return None


@console.register_panel
class OrganizationOverviewPanel(Panel):
    record = "organization"
    key = "overview"
    title = "Overview"
    owner = None
    order = 10

    def facts(self, obj: Model) -> list[Fact]:
        assert isinstance(obj, Organization)
        if obj.is_active is False:
            status = Fact(
                label="Status", value=f"Deactivated: {obj.is_not_active_reason or 'no reason'}", tone=Tone.DESTRUCTIVE
            )
        else:
            status = Fact(label="Status", value="Active", tone=Tone.SUCCESS)
        facts = [
            status,
            Fact(label="Created", value=obj.created_at.strftime("%b %-d, %Y")),
        ]
        if obj.is_pending_deletion:
            facts.append(Fact(label="Deletion", value="Pending", tone=Tone.WARNING))
        return facts

    def operations(self, obj: Model) -> list[Operation]:
        assert isinstance(obj, Organization)
        if obj.is_active is False:
            return []
        return [
            Operation(
                key="deactivate",
                label="Deactivate organization",
                handler=deactivate_organization,
                danger=True,
                description=(
                    "Members see the reason you pick instead of the app, but they can still sign in and use the API "
                    "through a browser session, and background work such as batch exports keeps running. To lock "
                    "an abuser out, also deactivate their user accounts."
                ),
                form_class=DeactivationReasonForm,
                undo_hint="To undo, reactivate the organization on its Django admin page.",
            )
        ]
