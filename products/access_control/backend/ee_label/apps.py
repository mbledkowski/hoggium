from django.apps import AppConfig


class EeLabelConfig(AppConfig):
    """Owns the historical ``ee`` app label for the FOSS access-control models.

    ``label`` stays ``ee`` because the models' tables (``ee_role`` and friends), their
    migrations and the ``ee.*`` migration dependencies across the codebase predate the
    move of the model code into FOSS. This app is not an enterprise package; Hoggium
    ships none.
    """

    name = "products.access_control.backend.ee_label"
    label = "ee"
    verbose_name = "Access control (FOSS)"
