from datetime import datetime

from posthog.test.base import APIBaseTest
from unittest.mock import MagicMock, patch

from django.core.cache import cache
from django.test import override_settings

from parameterized import parameterized
from rest_framework import status

from products.tasks.backend.access import (
    DesktopAccessDecision,
    DesktopAccessResolutionError,
    PostHogAIAccessDecision,
    get_desktop_access_decision,
)
from products.tasks.backend.logic.services.code_usage_gate import code_access_required_response


class TestDesktopAccessPolicy(APIBaseTest):
    def setUp(self) -> None:
        super().setUp()
        cache.clear()
        self.feature_flag_patcher = patch("products.tasks.backend.access.get_feature_flag_or_none")
        self.mock_feature_flag = self.feature_flag_patcher.start()

        def feature_flag_value(*_args: object, **_kwargs: object) -> bool:
            return False

        self.mock_feature_flag.side_effect = feature_flag_value

    def tearDown(self) -> None:
        self.feature_flag_patcher.stop()
        super().tearDown()

    @override_settings(DEBUG=True)
    def test_debug_mode_allows_access_without_external_resolution(self) -> None:
        decision = get_desktop_access_decision(self.user, self.organization)

        self.assertTrue(decision.allowed)
        self.mock_feature_flag.assert_not_called()

    def test_normal_user_is_allowed(self) -> None:
        decision = get_desktop_access_decision(self.user, self.organization)

        self.assertTrue(decision.allowed)
        self.assertIsNone(decision.reason)

    @override_settings(DESKTOP_SIGNUP_CUTOFF="2000-01-01T00:00:00+00:00")
    def test_override_grants_access_past_the_signup_cutoff(self) -> None:
        self.mock_feature_flag.side_effect = [True]

        decision = get_desktop_access_decision(self.user, self.organization)

        self.assertTrue(decision.allowed)
        self.assertEqual(self.mock_feature_flag.call_count, 1)

    @parameterized.expand(
        [
            ("joined_before_cutoff", "2026-10-02T00:00:00+00:00", "2026-10-01T23:59:59+00:00", True, True),
            ("joined_at_cutoff", "2026-10-02T00:00:00+00:00", "2026-10-02T00:00:00+00:00", True, False),
            ("naive_cutoff_reads_as_utc", "2026-10-02T00:00:00", "2026-10-02T00:00:01+00:00", True, False),
            ("cutoff_unset", "", "2026-10-03T00:00:00+00:00", True, True),
            ("gate_flag_off", "2026-10-02T00:00:00+00:00", "2026-10-03T00:00:00+00:00", False, True),
        ]
    )
    def test_signup_cutoff_blocks_new_users_without_a_reason(
        self,
        _name: str,
        cutoff: str,
        date_joined: str,
        gate_flag_enabled: bool,
        expected_allowed: bool,
    ) -> None:
        self.mock_feature_flag.side_effect = lambda key, *_args, **_kwargs: (
            gate_flag_enabled if key == "posthog-desktop-signup-gate" else False
        )
        self.user.date_joined = datetime.fromisoformat(date_joined)
        self.user.save(update_fields=["date_joined"])

        with override_settings(DESKTOP_SIGNUP_CUTOFF=cutoff):
            response = self.client.get(f"/api/projects/{self.team.id}/desktop/access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json(), {"allowed": expected_allowed, "reason": None})

    @patch(
        "products.tasks.backend.logic.services.code_usage_gate.get_desktop_access_decision",
        side_effect=DesktopAccessResolutionError("unavailable"),
    )
    @patch("products.tasks.backend.logic.services.code_usage_gate.get_authenticator_scopes", return_value=[])
    def test_compute_gate_fails_closed_on_resolution_error(self, _mock_scopes, _mock_decision) -> None:
        response = code_access_required_response(MagicMock(), self.organization)

        self.assertIsNotNone(response)
        assert response is not None
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data["code"], "desktop_access_unavailable")

    @parameterized.expand(
        [
            ("posthog_ai_task_skips_desktop_rules", "posthog_ai", "startup_plan", "grandfathered", None),
            ("posthog_ai_task_takes_the_2_0_decision", "posthog_ai", "allowed", "beta_off", "task_unavailable"),
            ("code_task_keeps_desktop_rules", "user_created", "startup_plan", "grandfathered", "code_access_required"),
        ]
    )
    @patch("products.tasks.backend.logic.services.code_usage_gate.get_authenticator_scopes", return_value=[])
    def test_task_gate_follows_the_task_origin(
        self, _name: str, origin_product: str, desktop: str, posthog_ai: str, expected_code: str | None, _mock_scopes
    ) -> None:
        with (
            patch(
                "products.tasks.backend.logic.services.code_usage_gate.get_desktop_access_decision",
                return_value=DesktopAccessDecision(desktop),
            ),
            patch(
                "products.tasks.backend.logic.services.code_usage_gate.get_posthog_ai_access_decision",
                return_value=PostHogAIAccessDecision(posthog_ai),
            ),
        ):
            response = code_access_required_response(MagicMock(), self.organization, origin_product=origin_product)

        self.assertEqual(response.data["code"] if response is not None else None, expected_code)

    @parameterized.expand(
        [
            ("override_none", None, False, False),
            ("override_control", "control", False, False),
            ("override_false_string", "false", False, False),
            ("gate_none_after_cutoff", False, True, True),
        ]
    )
    def test_indeterminate_flags(
        self,
        _name: str,
        override_value: object,
        signed_up_after_cutoff: bool,
        expected_raise: bool,
    ) -> None:
        self.mock_feature_flag.side_effect = [override_value, None]
        cutoff = "2000-01-01T00:00:00+00:00" if signed_up_after_cutoff else ""

        with override_settings(DESKTOP_SIGNUP_CUTOFF=cutoff):
            if expected_raise:
                with self.assertRaises(DesktopAccessResolutionError):
                    get_desktop_access_decision(self.user, self.organization)
                return
            decision = get_desktop_access_decision(self.user, self.organization)

        self.assertTrue(decision.allowed)

    @patch("products.tasks.backend.presentation.views.api.tasks_access.has_loops_access", return_value=True)
    def test_legacy_endpoint_uses_access_policy(self, _mock_loops) -> None:
        response = self.client.get("/api/code/invites/check-access/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json(), {"has_access": True, "has_loops_access": True})

    @patch(
        "products.tasks.backend.presentation.views.desktop_access.get_desktop_access_decision",
        side_effect=DesktopAccessResolutionError,
    )
    def test_project_endpoint_returns_retryable_service_error(self, _mock_decision) -> None:
        response = self.client.get(f"/api/projects/{self.team.id}/desktop/access/")

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.json()["code"], "desktop_access_unavailable")
