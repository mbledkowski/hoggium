# FOSS-owned history for the ``ee`` app label: the shared access-control models.

from django.conf import settings
from django.db import migrations, models

from posthog.migration_helpers import AddConstraintNotValid


class Migration(migrations.Migration):
    dependencies = [
        ("ee", "0069_squash_2026_11_02_finalize_fks"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="role",
            name="organization_access_level",
            field=models.SmallIntegerField(blank=True, choices=[(8, "administrator")], null=True),
        ),
        AddConstraintNotValid(
            model_name="role",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("organization_access_level__isnull", True), ("organization_access_level", 8), _connector="OR"
                ),
                name="role_org_access_level_admin_or_null",
            ),
        ),
    ]
