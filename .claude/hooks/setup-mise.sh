#!/bin/bash
# Export the mise toolchain for Claude commands; CLAUDE_ENV_FILE is a SessionStart feature.

if [ "$CLAUDE_CODE_REMOTE" = "true" ] || [ -z "$CLAUDE_ENV_FILE" ]; then
  exit 0
fi

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
VENV_DIR="$PROJECT_DIR/.posthog-dev/venv"
CACHE_FILE="$PROJECT_DIR/.posthog-dev/claude-env-cache"
MISE_CONFIG="$PROJECT_DIR/mise.toml"
ACTIVATOR="$PROJECT_DIR/bin/dev-activate.sh"
SHELL_SETUP="$PROJECT_DIR/bin/dev-shell.sh"
DEV_EXEC="$PROJECT_DIR/bin/dev-exec"

# SessionStart may omit the system directories needed to hash the cache inputs.
PATH="$PATH:/sbin:/usr/sbin"

# SessionStart may not inherit the standalone or Homebrew install paths.
find_binary() {
  local name="$1" candidate found
  shift
  found="$(command -v "$name" || true)"
  if [ -z "$found" ]; then
    for candidate in "$@"; do
      if [ -x "$candidate" ]; then
        found="$candidate"
        break
      fi
    done
  fi
  printf '%s' "$found"
}

MISE_BIN="$(find_binary mise /opt/homebrew/bin/mise /usr/local/bin/mise "$HOME/.local/bin/mise")"

if [ -z "$MISE_BIN" ]; then
  exit 0
fi

# The cache file holds the exported environment; keep it private.
umask 077

HASH_CMD=""
if command -v md5sum &>/dev/null; then
  HASH_CMD="md5sum"
elif command -v md5 &>/dev/null; then
  HASH_CMD="md5 -q"
elif command -v shasum &>/dev/null; then
  HASH_CMD="shasum"
fi

fingerprint() {
  local tag="$1" file
  shift
  [ -n "$HASH_CMD" ] || return 0
  {
    printf '%s\n' "$tag"
    for file in "$@"; do
      if [ -f "$file" ]; then
        printf '%s\n' "$file"
        cat "$file"
      fi
    done
  } | $HASH_CMD | awk '{print $1}'
}

MISE_HASH="$(fingerprint mise "$MISE_CONFIG" "$ACTIVATOR" "$SHELL_SETUP" "$DEV_EXEC")"

# Resume and compaction reuse CLAUDE_ENV_FILE. Skip identical trailing blocks
# so repeated starts don't exhaust argv space. Append without rewriting other hooks' exports.
append_env_block() {
  local block="$1" marker
  marker="# setup-mise block: $(printf '%s' "$block" | cksum | awk '{print $1 "-" $2}')"
  if [ "$(tail -n 1 "$CLAUDE_ENV_FILE" 2>/dev/null)" != "$marker" ]; then
    # Other hooks may leave the last line unterminated.
    printf '\n%s\n%s\n' "$block" "$marker" >> "$CLAUDE_ENV_FILE"
  fi
}

WANTED_HASH="$MISE_HASH"
if [ -f "$CACHE_FILE" ] && [ -n "$WANTED_HASH" ]; then
  CACHED_HASH=$(head -1 "$CACHE_FILE" | sed 's/^# manifest-hash: //')
  if [ "$CACHED_HASH" = "$WANTED_HASH" ]; then
    append_env_block "$(tail -n +2 "$CACHE_FILE")"
    exit 0
  fi
fi

# mise exec skips activation hooks. Run the activator and exclude .env from the snapshot.
snapshot_mise() {
  SNAPSHOT="$(cd "$PROJECT_DIR" && POSTHOG_SKIP_DOTENV=1 "$MISE_BIN" x -- bash -c 'test "$POSTHOG_DEV_ACTIVE" = 1 && bash "$POSTHOG_DEV_ROOT/bin/dev-activate.sh" >/dev/null 2>&1 && printenv' 2>/dev/null)"
  # An untrusted mise.toml yields a shell without the [env] block.
  if [ $? -ne 0 ] || [ -z "$SNAPSHOT" ] || ! printf '%s\n' "$SNAPSHOT" | grep -q '^POSTHOG_DEV_CACHE='; then
    return 1
  fi
}

if ! snapshot_mise; then
  echo "Warning: mise environment capture failed, skipping env setup" >&2
  exit 0
fi

ENV_CONTENT=""
while IFS='=' read -r key value; do
  ENV_CONTENT="${ENV_CONTENT}$(printf 'export %s=%q\n' "$key" "$value")"$'\n'
done < <(printf '%s\n' "$SNAPSHOT" | grep -E "^(PATH|POSTHOG_DEV_(ACTIVE|CACHE|ROOT)|UV_PROJECT_ENVIRONMENT|VIRTUAL_ENV|GOPATH|GOCACHE|GOMODCACHE|GOFLAGS|GOTOOLCHAIN|OPENSSL_[a-zA-Z0-9_]+|LDFLAGS|CPPFLAGS|RUST_[a-zA-Z0-9_]+|LIBRARY_PATH|MANPATH|DOTENV_FILE|DEBUG|POSTHOG_SKIP_MIGRATION_CHECKS|FLAGS_REDIS_URL|CLICKHOUSE_DATABASE|RUSTC_WRAPPER|SCCACHE_[a-zA-Z0-9_]+|COMPOSE_PROJECT_NAME)=")

if [ -d "$VENV_DIR/bin" ]; then
  ENV_CONTENT="${ENV_CONTENT}export PATH=\"${VENV_DIR}/bin:\$PATH\""$'\n'
  ENV_CONTENT="${ENV_CONTENT}export VIRTUAL_ENV=\"${VENV_DIR}\""$'\n'
fi

mkdir -p "$(dirname "$CACHE_FILE")"
append_env_block "$(printf '%s' "$ENV_CONTENT")"
printf '# manifest-hash: %s\n%s' "$MISE_HASH" "$ENV_CONTENT" > "$CACHE_FILE"

exit 0
