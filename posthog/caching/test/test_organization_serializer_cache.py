from posthog.test.base import BaseTest

from posthog.caching import organization_serializer_cache
from posthog.models.organization import Organization
from posthog.models.team import Team

from products.access_control.backend.models.access_control import AccessControl


class TestOrganizationSerializerCache(BaseTest):
    def setUp(self) -> None:
        super().setUp()
        self.team = Team.objects.create(organization=self.organization, name="cache test")

    def _version(self) -> int:
        return organization_serializer_cache._org_serializer_cache_version(str(self.organization_id))

    def test_team_write_bumps_org_version(self) -> None:
        before = self._version()
        self.team.name = "renamed"
        self.team.save()
        self.assertGreater(self._version(), before)

    def test_team_delete_bumps_org_version(self) -> None:
        before = self._version()
        self.team.delete()
        self.assertGreater(self._version(), before)

    def test_other_org_writes_do_not_bump_this_org(self) -> None:
        other_org = Organization.objects.create(name="other")
        before = self._version()
        Team.objects.create(organization=other_org)
        self.assertEqual(self._version(), before)

    def test_non_visibility_access_control_does_not_bump(self) -> None:
        before = self._version()
        AccessControl.objects.create(team=self.team, resource="feature_flag", access_level="editor")
        self.assertEqual(self._version(), before)

    def test_visibility_access_control_bumps(self) -> None:
        before = self._version()
        AccessControl.objects.create(team=self.team, resource="project", access_level="editor")
        self.assertGreater(self._version(), before)
