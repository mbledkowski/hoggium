"""Render the wizard tool catalog for the image build.

Usage:
    python manage.py render_wizard_tool_catalog
    python manage.py render_wizard_tool_catalog --output /tmp/tool-catalog.json
"""

from argparse import ArgumentParser
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand

from products.wizard.backend.tool_catalog.catalog import CATALOG_JSON, write_catalog


class Command(BaseCommand):
    help = "Render the wizard tool catalog from the warehouse source declarations to a JSON file."
    # An image build step that writes a file. ``write_catalog`` imports every warehouse source itself and fails
    # on the first broken one, so the system checks (URLconf included) would only add startup time.
    requires_system_checks: list[str] = []

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--output", type=Path, default=CATALOG_JSON, help="Where to write the catalog.")

    def handle(self, *args: Any, output: Path, **options: Any) -> None:
        write_catalog(output)
        self.stdout.write(f"Wrote the wizard tool catalog to {output}")
