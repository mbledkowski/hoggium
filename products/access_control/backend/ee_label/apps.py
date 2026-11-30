from django.apps import AppConfig


class EeLabelConfig(AppConfig):
    """Owns the ``ee`` app label when the proprietary ``ee`` package is absent.

    Installed from ``posthog.settings.web`` instead of ``ee.apps.EnterpriseConfig``.
    Its only job is to give the FOSS access-control models (``Meta.app_label = "ee"``)
    an installed app and a migration directory.
    """

    name = "products.access_control.backend.ee_label"
    label = "ee"
    verbose_name = "Access control (FOSS)"
