#!/usr/bin/env bash
set -euo pipefail

# Preserve Compose escapes and container shell variables during upgrade rendering.
envsubst '$DOMAIN $HOGGIUM_SECRET $ENCRYPTION_SALT_KEYS $REGISTRY_URL $HOGGIUM_APP_TAG $TLS_BLOCK'
