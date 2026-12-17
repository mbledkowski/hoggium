import pytest

from django.test import override_settings

from posthog.models import Organization, Team, User

from products.tasks.backend.logic.services.compute_quota import (
    ComputeQuotaDenialReason,
    ai_credits_compute_origins,
    get_compute_quota_denial_reason,
    is_compute_quota_exhausted,
)
from products.tasks.backend.models import Task, TaskClientProvenance


@pytest.mark.django_db
class TestComputeQuota:
    @pytest.fixture(autouse=True)
    def setup(self):
        organization = Organization.objects.create(name="test")
        self.team = Team.objects.create(organization=organization, name="test")

    def task(self, **overrides):
        defaults = {
            "team": self.team,
            "title": "task",
            "description": "task",
            "origin_product": Task.OriginProduct.USER_CREATED,
            "client_provenance": TaskClientProvenance.POSTHOG_DESKTOP,
        }
        defaults.update(overrides)
        return Task.objects.create(**defaults)

    @override_settings(TASKS_COMPUTE_QUOTA_ENFORCEMENT_ENABLED=False)
    def test_any_deactivated_org_blocks_even_with_enforcement_off(self):
        self.team.organization.is_active = False
        self.team.organization.is_not_active_reason = "Past due invoice"
        self.team.organization.save()

        assert is_compute_quota_exhausted(self.task())
        assert get_compute_quota_denial_reason(self.task()) == ComputeQuotaDenialReason.ORGANIZATION_DEACTIVATED

    @override_settings(TASKS_COMPUTE_QUOTA_ENFORCEMENT_ENABLED=True)
    def test_deactivated_organization_still_blocks_staff_task(self):
        staff_user = User.objects.create(email="staff@example.com", is_staff=True)
        self.team.organization.is_active = False
        self.team.organization.save(update_fields=["is_active"])

        assert (
            get_compute_quota_denial_reason(self.task(created_by=staff_user))
            == ComputeQuotaDenialReason.ORGANIZATION_DEACTIVATED
        )

    @override_settings(AI_CREDITS_COMPUTE_BILLED_ORIGINS=["posthog_ai", "user_created", "space_setup"])
    def test_desktop_origins_can_never_bill_into_ai_credits(self):
        assert ai_credits_compute_origins() == frozenset({"posthog_ai"})
