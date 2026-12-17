from unittest.mock import patch

from django.test import TestCase

from parameterized import parameterized

from posthog.models.integration import Integration
from posthog.models.organization import Organization
from posthog.models.team.team import Team
from posthog.models.user import User

from products.slack_app.backend.temporal import (
    PostHogCodeSlackMentionWorkflowInputs,
    enforce_posthog_code_billing_quota_activity,
)


class TestEnforcePostHogCodeBillingQuotaActivity(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="TestOrg")
        self.team = Team.objects.create(organization=self.org, name="TestTeam")
        self.user = User.objects.create(email="alice@example.com")
        self.integration = Integration.objects.create(team=self.team, kind="slack", integration_id="T_SLACK", config={})

    def _call(
        self,
        *,
        untagged_followup: bool,
        confirmed: bool,
        untagged_question: bool = False,
        untagged_question_confirmed: bool = False,
    ) -> bool:
        inputs = PostHogCodeSlackMentionWorkflowInputs(
            event={},
            integration_id=self.integration.id,
            slack_team_id="T_SLACK",
            user_id=self.user.id,
            untagged_followup=untagged_followup,
            untagged_followup_confirmed=confirmed,
            untagged_question=untagged_question,
            untagged_question_confirmed=untagged_question_confirmed,
        )
        return enforce_posthog_code_billing_quota_activity(inputs, "C001", "1000.0000", "U_BOB")

    def test_a_team_within_quota_is_not_blocked(self):
        with patch("products.slack_app.backend.api.post_quota_exhausted_denial") as mock_denial:
            assert self._call(untagged_followup=True, confirmed=False) is False
        mock_denial.assert_not_called()

    @parameterized.expand(
        [
            ("not_approved_mention", False, False, True, True),
            ("null_consent_mention", None, False, True, True),
            ("not_approved_unconfirmed_reply", False, True, True, False),
            ("approved_mention", True, False, False, False),
        ]
    )
    def test_ai_consent_gates_the_run_before_the_quota(
        self, _name, approved, untagged_followup, expect_blocked, expect_denial
    ):
        self.org.is_ai_data_processing_approved = approved
        self.org.save()
        with patch("products.slack_app.backend.api.post_ai_processing_not_approved_denial") as mock_denial:
            blocked = self._call(untagged_followup=untagged_followup, confirmed=False)

        assert blocked is expect_blocked
        assert mock_denial.called is expect_denial
