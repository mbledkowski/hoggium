# FOSS-owned history for the ``ee`` app label: the shared access-control models.

from django.db import migrations

from posthog.migration_helpers import ValidateConstraint


class Migration(migrations.Migration):
    dependencies = [
        ("ee", "0071_role_organization_access_level"),
    ]

    operations = [
        ValidateConstraint(model_name="role", name="role_org_access_level_admin_or_null"),
    ]
