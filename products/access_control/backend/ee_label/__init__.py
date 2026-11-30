"""FOSS-owned Django app for the historical ``ee`` label.

The access-control models in ``products.access_control.backend.models`` declare
``Meta.app_label = "ee"`` because their tables (``ee_role`` and friends) and the
``ee.*`` migration dependencies used across the codebase predate the move of the
model code into FOSS. When the proprietary ``ee`` package is not installed, this app
owns that label: it registers the models and supplies their migration history.
"""
