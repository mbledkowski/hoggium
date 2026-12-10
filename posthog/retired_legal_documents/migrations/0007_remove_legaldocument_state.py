from django.db import migrations

from posthog.migration_helpers import DropForeignKey


class Migration(migrations.Migration):
    """Take LegalDocument out of Django's state and drop its foreign keys.

    The legal documents product was removed from this fork, so nothing reads or writes the table.
    The table stays until a later migration drops it with SafeDropTable.

    The foreign keys go now. Once Django cannot see the model, deleting an organization or a user
    stops cascading into this table, and the deferred constraints would fail that delete at COMMIT.
    Both keys point at hot tables, so each drop commits on its own to keep the parent locks short.
    """

    atomic = False

    dependencies = [
        ("legal_documents", "0006_backfill_signed_pdf_stored"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[migrations.DeleteModel(name="LegalDocument")],
            database_operations=[
                DropForeignKey("legal_documents_legaldocument", column="organization_id"),
                DropForeignKey("legal_documents_legaldocument", column="created_by_id"),
            ],
        ),
    ]
