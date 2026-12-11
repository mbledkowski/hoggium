#!/usr/bin/env python
"""Seed a smoke-test user/key or verify local object storage inside the web container.

Fed through Docker Compose by bin/hobby-smoke.py:
    docker compose -p hoggium-hobby exec -T web env PYTHONPATH=/code:/python-runtime python - < bin/hobby-ci-setup-user.py

Default mode prints "{project_api_token}|||{personal_api_key}" to stdout on success.
Pass --check-object-storage to run a write/read/presign/delete round trip instead.
"""

import os
import sys
import uuid
import secrets
import argparse
from urllib.parse import urlparse

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "posthog.settings")
django.setup()

from django.conf import settings  # noqa: E402

from posthog.accessible_teams import AccessibleTeams  # noqa: E402
from posthog.models import Organization, PersonalAPIKey, Team, User  # noqa: E402
from posthog.personal_api_key_minting import mint_personal_api_key  # noqa: E402
from posthog.storage import object_storage  # noqa: E402

SMOKE_USER_EMAIL = "smoke@hoggium.test"
SMOKE_KEY_LABEL = "hobby-smoke-test"


def seed_smoke_user() -> None:
    org = Organization.objects.first()
    if not org:
        org = Organization.objects.create(name="Hobby Smoke Org")

    team = Team.objects.filter(organization=org).first()
    if not team:
        team = Team.objects.create(organization=org, name="Default project")
    team.session_recording_opt_in = True
    team.save(update_fields=["session_recording_opt_in"])

    user = User.objects.filter(email=SMOKE_USER_EMAIL).first()
    if not user:
        user = User.objects.create_and_join(org, SMOKE_USER_EMAIL, secrets.token_urlsafe(24), "Hobby Smoke")

    PersonalAPIKey.objects.filter(user=user, label=SMOKE_KEY_LABEL).delete()
    minted = mint_personal_api_key(
        user,
        label=SMOKE_KEY_LABEL,
        scopes=[
            "query:read",
            "logs:read",
            "error_tracking:read",
            "session_recording:read",
            "tracing:read",
            "feature_flag:write",
            "person:write",
        ],
        teams=AccessibleTeams.all_for(user),
    )
    print(f"{team.api_token}|||{minted.value}")  # noqa: T201


def check_object_storage() -> None:
    if not settings.OBJECT_STORAGE_ENABLED:
        raise RuntimeError("OBJECT_STORAGE_ENABLED is false")

    bucket = settings.OBJECT_STORAGE_BUCKET
    key = f"hobby-smoke/{uuid.uuid4().hex}.txt"
    payload = f"hoggium-smoke-{uuid.uuid4().hex}"

    try:
        object_storage.write(key, payload)
        read_back = object_storage.read(key)
        if read_back != payload:
            raise RuntimeError(f"Object read-back mismatch in bucket {bucket!r}")

        presigned = object_storage.get_presigned_url(key, expiration=60)
        if not presigned:
            raise RuntimeError(f"Failed to generate presigned URL for bucket {bucket!r}")
        parsed = urlparse(presigned)
        expected_suffix = f"/{bucket}/{key}"
        if not parsed.path.endswith(expected_suffix):
            raise RuntimeError(f"Presigned URL path {parsed.path!r} does not end with {expected_suffix!r}")
    finally:
        try:
            object_storage.delete(key)
        except Exception:
            pass

    print(f"object_storage_ok:{bucket}")  # noqa: T201


def main() -> int:
    parser = argparse.ArgumentParser(description="Hobby smoke container helper")
    parser.add_argument(
        "--check-object-storage",
        action="store_true",
        help="Write, read, presign-check, and delete a small object in the configured bucket.",
    )
    args = parser.parse_args()
    if args.check_object_storage:
        check_object_storage()
    else:
        seed_smoke_user()
    return 0


if __name__ == "__main__":
    sys.exit(main())
