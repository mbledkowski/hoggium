from datetime import datetime, timedelta

from posthog.test.base import BaseTest, count_organization_access_cache_round_trips
from unittest import mock
from unittest.mock import patch

from django.core.cache import cache
from django.utils import timezone

from parameterized import parameterized

from posthog.models import Organization, OrganizationInvite
from posthog.models.organization import BillingPeriod, OrganizationMembership
from posthog.models.user import User
from posthog.organization_caching import (
    get_cached_organization,
    get_cached_organization_membership,
    get_cached_organization_memberships,
)
from posthog.plugins.test.mock import mocked_plugin_github_request, mocked_plugin_requests_get
from posthog.plugins.test.plugin_archives import HELLO_WORLD_PLUGIN_GITHUB_ZIP

from products.cdp.backend.models.plugin import Plugin


class TestOrganization(BaseTest):
    def setUp(self):
        super().setUp()
        cache.clear()

    def test_new_organizations_start_on_most_specific_access_resolution(self):
        organization = Organization.objects.create(name="Fresh org")
        self.assertTrue(organization.uses_most_specific_access_resolution)

        opted_out = Organization.objects.create(name="Opted out org", uses_most_specific_access_resolution=False)
        self.assertFalse(opted_out.uses_most_specific_access_resolution)

    @parameterized.expand(
        [
            ("new_name", "Bar Baz Corp", "bar-baz-corp"),
            ("name_with_same_slug", "Foo Inc!", "foo-inc"),
        ]
    )
    def test_rename_updates_slug(self, _name, new_name, expected_slug):
        organization = Organization.objects.create(name="Foo Inc")
        organization.name = new_name
        organization.save()
        organization.refresh_from_db()
        self.assertEqual(organization.slug, expected_slug)

    def test_rename_to_taken_slug_appends_suffix(self):
        Organization.objects.create(name="Bar Baz")
        organization = Organization.objects.create(name="Foo Inc")
        organization.name = "Bar Baz"
        organization.save()
        in_memory_slug = organization.slug
        organization.refresh_from_db()
        self.assertRegex(organization.slug, r"^bar-baz-[a-z]{4}$")
        self.assertEqual(in_memory_slug, organization.slug)

    def test_save_without_rename_keeps_diverged_slug(self):
        Organization.objects.create(name="Foo Inc")
        organization = Organization.objects.create(name="Foo Inc")
        organization.refresh_from_db()
        suffixed_slug = organization.slug
        self.assertRegex(suffixed_slug, r"^foo-inc-[a-z]{4}$")
        organization.is_member_join_email_enabled = False
        organization.save()
        organization.refresh_from_db()
        self.assertEqual(organization.slug, suffixed_slug)

    def test_stale_instance_save_does_not_regenerate_slug(self):
        Organization.objects.create(name="Foo Inc")
        organization = Organization.objects.create(name="Foo Inc")
        organization.refresh_from_db()
        suffixed_slug = organization.slug
        stale_copy = Organization.objects.get(pk=organization.pk)
        organization.name = "Bar Baz"
        organization.save()
        stale_copy.is_member_join_email_enabled = False
        stale_copy.save()
        organization.refresh_from_db()
        self.assertEqual(organization.slug, suffixed_slug)

    @parameterized.expand(
        [
            ("name_included", ["name"], "new-name", "New Name"),
            ("name_excluded", ["is_member_join_email_enabled"], "foo-inc", "Foo Inc"),
        ]
    )
    def test_rename_with_update_fields(self, _name, update_fields, expected_slug, expected_name):
        organization = Organization.objects.create(name="Foo Inc")
        organization.name = "New Name"
        organization.save(update_fields=update_fields)
        organization.refresh_from_db()
        self.assertEqual(organization.slug, expected_slug)
        self.assertEqual(organization.name, expected_name)

    def test_organization_active_invites(self):
        self.assertEqual(self.organization.invites.count(), 0)
        self.assertEqual(self.organization.active_invites.count(), 0)

        OrganizationInvite.objects.create(organization=self.organization)
        self.assertEqual(self.organization.invites.count(), 1)
        self.assertEqual(self.organization.active_invites.count(), 1)

        expired_invite = OrganizationInvite.objects.create(organization=self.organization)
        OrganizationInvite.objects.filter(id=expired_invite.id).update(created_at=timezone.now() - timedelta(hours=73))
        self.assertEqual(self.organization.invites.count(), 2)
        self.assertEqual(self.organization.active_invites.count(), 1)

    @mock.patch("posthog.plugins.utils.github_request", side_effect=mocked_plugin_github_request)
    @mock.patch("posthog.plugins.utils.requests.get", side_effect=mocked_plugin_requests_get)
    def test_plugins_are_preinstalled_on_self_hosted(self, mock_get, mock_github_request):
        with self.is_cloud(False):
            with self.settings(PLUGINS_PREINSTALLED_URLS=["https://github.com/PostHog/helloworldplugin/"]):
                new_org, _, _ = Organization.objects.bootstrap(
                    self.user,
                    plugins_access_level=Organization.PluginsAccessLevel.INSTALL,
                )

        self.assertEqual(Plugin.objects.filter(organization=new_org, is_preinstalled=True).count(), 1)
        self.assertEqual(
            Plugin.objects.filter(organization=new_org, is_preinstalled=True).get().name,
            "helloworldplugin",
        )
        self.assertEqual(mock_github_request.call_count, 1)
        self.assertEqual(mock_get.call_count, 1)
        mock_get.assert_any_call(
            f"https://github.com/PostHog/helloworldplugin/archive/{HELLO_WORLD_PLUGIN_GITHUB_ZIP[0]}.zip",
            headers={},
        )

    @mock.patch("posthog.plugins.utils.github_request", side_effect=mocked_plugin_github_request)
    @mock.patch("posthog.plugins.utils.requests.get", side_effect=mocked_plugin_requests_get)
    def test_plugins_are_not_preinstalled_on_cloud(self, mock_get, mock_github_request):
        with self.is_cloud(True):
            with self.settings(PLUGINS_PREINSTALLED_URLS=["https://github.com/PostHog/helloworldplugin/"]):
                new_org, _, _ = Organization.objects.bootstrap(
                    self.user,
                    plugins_access_level=Organization.PluginsAccessLevel.INSTALL,
                )

        self.assertEqual(Plugin.objects.filter(organization=new_org, is_preinstalled=True).count(), 0)
        self.assertEqual(mock_github_request.call_count, 0)
        self.assertEqual(mock_get.call_count, 0)

    def test_plugins_access_level_is_determined_based_on_realm(self):
        with self.is_cloud(True):
            new_org, _, _ = Organization.objects.bootstrap(self.user)
            assert new_org.plugins_access_level == Organization.PluginsAccessLevel.CONFIG

        with self.is_cloud(False):
            new_org, _, _ = Organization.objects.bootstrap(self.user)
            assert new_org.plugins_access_level == Organization.PluginsAccessLevel.ROOT

    def test_default_anonymize_ips_based_on_deployment(self):
        # EU deployment should default to True
        with self.settings(CLOUD_DEPLOYMENT="EU"):
            eu_org, _, _ = Organization.objects.bootstrap(self.user, name="EU Org")
            self.assertTrue(eu_org.default_anonymize_ips)

        # US deployment should default to False
        with self.settings(CLOUD_DEPLOYMENT="US"):
            us_org, _, _ = Organization.objects.bootstrap(self.user, name="US Org")
            self.assertFalse(us_org.default_anonymize_ips)

        # No deployment setting should default to False
        with self.settings(CLOUD_DEPLOYMENT=None):
            no_deployment_org, _, _ = Organization.objects.bootstrap(self.user, name="No Deployment Org")
            self.assertFalse(no_deployment_org.default_anonymize_ips)

        # Explicit value should override deployment setting
        with self.settings(CLOUD_DEPLOYMENT="EU"):
            explicit_org, _, _ = Organization.objects.bootstrap(
                self.user, name="Explicit Org", default_anonymize_ips=False
            )
            self.assertFalse(explicit_org.default_anonymize_ips)

    @parameterized.expand(
        [
            ("eu_defaults_to_opted_out", "EU", None, False),
            ("us_defaults_to_opted_in", "US", None, True),
            ("unset_deployment_defaults_to_opted_in", None, None, True),
            ("explicit_value_overrides_eu_default", "EU", True, True),
        ]
    )
    def test_default_is_ai_training_opted_in_based_on_deployment(
        self, _name, cloud_deployment, explicit_value, expected
    ):
        with self.settings(CLOUD_DEPLOYMENT=cloud_deployment):
            extra_kwargs = {} if explicit_value is None else {"is_ai_training_opted_in": explicit_value}
            org, _, _ = Organization.objects.bootstrap(self.user, name=_name, **extra_kwargs)
            self.assertEqual(org.is_ai_training_opted_in, expected)

    def test_update_available_product_features_ignored_if_usage_info_exists(self):
        with self.is_cloud(False):
            new_org, _, _ = Organization.objects.bootstrap(self.user)

            new_org.available_product_features = [{"key": "test1", "name": "test1"}, {"key": "test2", "name": "test2"}]
            new_org.update_available_product_features()
            assert new_org.available_product_features == []

            new_org.available_product_features = [{"key": "test1", "name": "test1"}, {"key": "test2", "name": "test2"}]
            new_org.usage = {"events": {"usage": 1000, "limit": None}}
            new_org.update_available_product_features()
            assert new_org.available_product_features == [
                {"key": "test1", "name": "test1"},
                {"key": "test2", "name": "test2"},
            ]

    @parameterized.expand(
        [
            ("no_features", None, "free"),
            ("empty_features", [], "free"),
            ("unknown_feature_treated_as_paid", [{"key": "made_up_feature"}], "paid"),
            ("scale_feature_present", [{"key": "recordings_file_export"}], "paid"),
            ("multiple_scale_features", [{"key": "zapier"}, {"key": "group_analytics"}], "paid"),
            ("malformed_entries_ignored", [None, {}, {"key": None}], "free"),
        ]
    )
    def test_get_plan_tier(self, _name, available_product_features, expected_tier):
        self.organization.available_product_features = available_product_features
        self.organization.save()
        self.assertEqual(self.organization.get_plan_tier(), expected_tier)

    def test_session_age_caching(self):
        # Test caching when session_cookie_age is set
        self.organization.session_cookie_age = 3600
        self.organization.save()
        self.assertEqual(cache.get(f"org_session_age:{self.organization.id}"), 3600)

        # Test cache deletion when session_cookie_age is set to None
        self.organization.session_cookie_age = None
        self.organization.save()
        self.assertIsNone(cache.get(f"org_session_age:{self.organization.id}"))

        # Test cache update when session_cookie_age changes
        self.organization.session_cookie_age = 7200
        self.organization.save()
        self.assertEqual(cache.get(f"org_session_age:{self.organization.id}"), 7200)

    def test_access_cache_reuses_organization_and_membership_details(self):
        with self.settings(ORGANIZATION_ACCESS_CACHE_ENABLED=True):
            with self.assertNumQueries(1):
                membership = get_cached_organization_membership(self.organization.id, self.user)
            assert membership is not None
            assert membership.organization == self.organization
            assert membership.user == self.user

            with self.assertNumQueries(1):
                assert get_cached_organization_memberships(self.user)[0].organization == self.organization

            with self.assertNumQueries(0):
                assert get_cached_organization(self.organization.id) == self.organization
                assert get_cached_organization_membership(self.organization.id, self.user) == membership
                assert get_cached_organization_memberships(self.user)[0] == membership

    @parameterized.expand(
        [
            ("memberships_one_organization_cold", 1, False, False, 4),
            ("memberships_many_organizations_cold", 5, False, False, 4),
            ("memberships_one_organization_warm", 1, True, False, 4),
            ("memberships_many_organizations_warm", 5, True, False, 4),
            ("membership_cold", 1, False, True, 1),
            ("membership_warm", 1, True, True, 1),
        ]
    )
    def test_access_cache_reads_in_constant_round_trips(self, _name, organization_count, warm, single, round_trips):
        organizations = [self.organization]
        for index in range(organization_count - 1):
            organization = Organization.objects.create(name=f"Extra organization {index}")
            OrganizationMembership.objects.create(organization=organization, user=self.user)
            organizations.append(organization)

        def lookup() -> list[OrganizationMembership]:
            if not single:
                return get_cached_organization_memberships(self.user)
            membership = get_cached_organization_membership(self.organization.id, self.user)
            return [] if membership is None else [membership]

        with self.settings(ORGANIZATION_ACCESS_CACHE_ENABLED=True):
            if warm:
                lookup()

            with count_organization_access_cache_round_trips() as cache_round_trips:
                memberships = lookup()

            assert cache_round_trips() == round_trips
            expected = {self.organization} if single else set(organizations)
            assert {membership.organization for membership in memberships} == expected

    def test_access_cache_invalidation_reaches_values_cached_by_another_django_release(self):
        with self.settings(ORGANIZATION_ACCESS_CACHE_ENABLED=True):
            with patch("posthog.organization_caching._PICKLE_NAMESPACE", "django5.2"):
                assert get_cached_organization_membership(self.organization.id, self.user) is not None

            with patch("posthog.organization_caching._PICKLE_NAMESPACE", "django6.1"):
                with self.assertNumQueries(1):
                    membership = get_cached_organization_membership(self.organization.id, self.user)
                assert membership is not None
                membership.level = OrganizationMembership.Level.ADMIN
                with self.captureOnCommitCallbacks(execute=True):
                    membership.save()

            with patch("posthog.organization_caching._PICKLE_NAMESPACE", "django5.2"):
                cached = get_cached_organization_membership(self.organization.id, self.user)
            assert cached is not None
            assert cached.level == OrganizationMembership.Level.ADMIN

    def test_access_cache_is_invalidated_when_organization_or_membership_changes(self):
        with self.settings(ORGANIZATION_ACCESS_CACHE_ENABLED=True):
            membership = get_cached_organization_membership(self.organization.id, self.user)
            assert membership is not None
            get_cached_organization_memberships(self.user)

            membership.level = OrganizationMembership.Level.ADMIN
            with self.captureOnCommitCallbacks(execute=True):
                membership.save()
            updated_membership = get_cached_organization_membership(self.organization.id, self.user)
            assert updated_membership is not None
            assert updated_membership.level == OrganizationMembership.Level.ADMIN
            assert get_cached_organization_memberships(self.user)[0].level == OrganizationMembership.Level.ADMIN

            self.organization.name = "Updated organization"
            self.organization.save()
            updated_organization = get_cached_organization(self.organization.id)
            assert updated_organization is not None
            assert updated_organization.name == "Updated organization"

            with self.captureOnCommitCallbacks(execute=True):
                membership.delete()
            assert get_cached_organization_membership(self.organization.id, self.user) is None
            assert get_cached_organization_memberships(self.user) == []

    def test_access_cache_is_invalidated_when_membership_is_created(self):
        with self.settings(ORGANIZATION_ACCESS_CACHE_ENABLED=True):
            new_user = User.objects.create_user(
                email="cache-membership@example.com", password="password", first_name="Cache"
            )

            # Cache both the missing individual membership and the user's empty membership list.
            assert get_cached_organization_membership(self.organization.id, new_user) is None
            assert get_cached_organization_memberships(new_user) == []

            with self.captureOnCommitCallbacks(execute=True):
                OrganizationMembership.objects.create(organization=self.organization, user=new_user)

            membership = get_cached_organization_membership(self.organization.id, new_user)
            assert membership is not None
            assert membership.user_id == new_user.id
            assert [item.id for item in get_cached_organization_memberships(new_user)] == [membership.id]

    @parameterized.expand(
        [
            ("valid_period", {"period": ["2024-01-01T00:00:00Z", "2024-02-01T00:00:00Z"]}, True),
            (
                "valid_period_with_other_data",
                {"period": ["2024-01-01T00:00:00Z", "2024-02-01T00:00:00Z"], "events": {"usage": 1000}},
                True,
            ),
            ("no_usage", None, False),
            ("empty_usage", {}, False),
            ("no_period_key", {"events": {"usage": 1000}}, False),
            ("period_none", {"period": None}, False),
            ("period_empty_list", {"period": []}, False),
            ("period_one_element", {"period": ["2024-01-01T00:00:00Z"]}, False),
            ("period_invalid_date_format", {"period": ["invalid", "2024-02-01T00:00:00Z"]}, False),
            ("period_non_iso_format", {"period": ["01/01/2024", "02/01/2024"]}, False),
        ]
    )
    def test_current_billing_period(self, name, usage_data, should_return_period):
        self.organization.usage = usage_data
        self.organization.save()

        result = self.organization.current_billing_period

        if should_return_period:
            self.assertIsNotNone(result)
            assert result is not None  # Type narrowing for mypy
            self.assertIsInstance(result, BillingPeriod)
            self.assertIsInstance(result.start, datetime)
            self.assertIsInstance(result.end, datetime)
            self.assertLess(result.start, result.end)
        else:
            self.assertIsNone(result)


class TestOrganizationMembership(BaseTest):
    @patch("posthoganalytics.capture")
    def test_event_sent_when_membership_level_changed(
        self,
        mock_capture,
    ):
        user = self._create_user("user1")
        organization = Organization.objects.create(name="Test Org")
        membership = OrganizationMembership.objects.create(user=user, organization=organization, level=1)
        mock_capture.assert_not_called()
        # change the level
        membership.level = 15
        membership.save()
        # check that the event was sent
        mock_capture.assert_called_once_with(
            event="membership level changed",
            distinct_id=user.distinct_id,
            properties={
                "new_level": 15,
                "previous_level": 1,
                "$set": mock.ANY,
                "$update_person_last_seen_at": False,
            },
            groups=mock.ANY,
        )
