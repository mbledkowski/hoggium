from django.db import migrations


class Migration(migrations.Migration):
    """Keeps the historical migration node; the backfill it ran lived in the enterprise package.

    The forward operation used to enqueue the Vercel connectable-resource backfill from
    ``ee.api.vercel.tasks``. Hoggium has no enterprise package and no Vercel connectable resources can
    be created on this install, so the action is unavailable and the node runs as a no-op. The
    dependency and operation position stay fixed so existing histories and squashes keep the same
    graph.
    """

    dependencies = [
        ("posthog", "1073_migrate_dashboards_models"),
    ]

    operations = [
        migrations.RunPython(migrations.RunPython.noop, migrations.RunPython.noop, elidable=True),
    ]
