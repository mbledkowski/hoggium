from django.db import migrations

from posthog.migration_helpers import SafeDropTable


class Migration(migrations.Migration):
    """Drop the tables of the removed billing alerts product.

    Billing alerts read PostHog Cloud billing data, which a self-hosted instance does not have, so the
    product was removed with its app and migrations. Its tables have no foreign keys into core tables,
    and SafeDropTable skips a table that a database never created.
    """

    dependencies = [
        ("posthog", "1471_seal_replay_reverse_accessors"),
    ]

    operations = [
        SafeDropTable(["billing_alerts_event", "billing_alerts_evaluation_claim", "billing_alerts_configuration"]),
    ]
