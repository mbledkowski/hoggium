#!/bin/bash
# Patches the Electron binary's Info.plist to show "Hoggium (Development)" in the macOS menu bar

set -e

# Resolve by path: git rev-parse --show-toplevel returns the monorepo root,
# which has no electron install.
REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
PLIST_FILE="$REPO_ROOT/node_modules/electron/dist/Electron.app/Contents/Info.plist"

if [ ! -f "$PLIST_FILE" ]; then
  exit 0
fi

if /usr/libexec/PlistBuddy -c "Print :CFBundleName" "$PLIST_FILE" | grep -q "Hoggium (Development)"; then
  exit 0
fi

/usr/libexec/PlistBuddy -c "Set :CFBundleName 'Hoggium (Development)'" "$PLIST_FILE"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName 'Hoggium (Development)'" "$PLIST_FILE"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier 'com.posthog.array.dev'" "$PLIST_FILE"
