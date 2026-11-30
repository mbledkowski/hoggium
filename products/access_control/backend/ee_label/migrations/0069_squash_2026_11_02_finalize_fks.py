# FOSS-owned history for the ``ee`` app label: the shared access-control models.

from django.conf import settings
from django.db import migrations, models

import posthog.migration_helpers.squash_idempotent

# Historical ``ee`` nodes that open-source migrations in other apps name as
# dependencies. Both were the last step before the schema settled, so they resolve
# to this file: whatever depended on them must run after the Role graph is final.
REPLACED_BY_FINALIZE = [
    ("ee", "0061_squash_2026_09_07_finalize_fks"),
    ("ee", "0067_remove_scimrequestlog_identity_provider_config_and_more"),
]


class Migration(migrations.Migration):
    replaces = REPLACED_BY_FINALIZE

    initial = True

    dependencies = [
        ("ee", "0001_squash_2026_11_02_initial"),
    ]

    operations = [
        posthog.migration_helpers.squash_idempotent.AddFieldIfMissing(
            model_name="role",
            name="members",
            field=models.ManyToManyField(through="ee.RoleMembership", to=settings.AUTH_USER_MODEL),
        ),
    ]
