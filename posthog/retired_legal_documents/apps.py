"""Retired legal documents app.

The product was removed from the fork. Its app label still owns the `django_migrations` rows and
the `legal_documents_legaldocument` table on deployed databases, so the app stays installed for
the state-only removal in migration 0007. Do not add models, views, or routes here.
"""

from django.apps import AppConfig


class LegalDocumentsConfig(AppConfig):
    name = "posthog.retired_legal_documents"
    label = "legal_documents"
    verbose_name = "Legal documents (retired)"
