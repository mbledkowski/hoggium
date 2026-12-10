#!/usr/bin/env bash
# Builds phrocs from this checkout's tools/phrocs. Hoggium has no release feed
# to download a prebuilt binary from, so the pinned Go toolchain builds it.
set -euo pipefail

PHROCS_BIN="bin/phrocs"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)/tools/phrocs"

MODE="ensure"
[ "${1:-}" = "--update" ] && MODE="update"

if [ "$MODE" = "update" ] && [ -n "${CI:-}" ]; then
  exit 0
fi

if [ "$MODE" = "ensure" ] && [ -x "$PHROCS_BIN" ]; then
  exit 0
fi

if [ ! -f "${SOURCE_DIR}/go.mod" ]; then
  echo "phrocs: no source tree at ${SOURCE_DIR}" >&2
  if [ -x "$PHROCS_BIN" ]; then
    echo "phrocs: keeping existing binary" >&2
    exit 0
  fi
  exit 1
fi

if ! command -v go >/dev/null 2>&1; then
  echo "phrocs: Go is not installed; install the toolchain from mise and retry" >&2
  if [ -x "$PHROCS_BIN" ]; then
    echo "phrocs: keeping existing binary" >&2
    exit 0
  fi
  exit 1
fi

mkdir -p bin
echo "phrocs: building from ${SOURCE_DIR}"
(cd "$SOURCE_DIR" && go build -trimpath -o "${SCRIPT_DIR}/../${PHROCS_BIN}" .)
echo "phrocs: built ${PHROCS_BIN}"
