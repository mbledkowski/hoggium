#!/usr/bin/env bash
# IMPORTANT: This script must NEVER use sudo. It runs automatically on every
# shell activation, so requiring elevated privileges would condition developers
# to blindly grant root access to code that changes without notice.

set -euo pipefail

# ── Colors & symbols ────────────────────────────────────────────────
readonly C_RESET=$'\033[0m'
readonly C_DIM=$'\033[2m'
readonly C_GREEN=$'\033[32m'
readonly C_YELLOW=$'\033[33m'
readonly C_RED=$'\033[31m'
readonly C_CYAN=$'\033[1;36m'
readonly C_BOLD=$'\033[1m'
readonly SPINNER_FRAMES=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')

_ACTIVATION_TMPFILES=()
_cleanup_tmpfiles() {
  for f in "${_ACTIVATION_TMPFILES[@]}"; do
    rm -f "$f" 2>/dev/null
  done
}
trap _cleanup_tmpfiles EXIT

_strip_ansi() {
  sed $'s/\x1b\\[[0-9;]*[a-zA-Z]//g' | tr -d '\r'
}

_save_failure_log() {
  local label="$1"
  local tmpfile="$2"
  local logdir="$POSTHOG_DEV_CACHE/activation-error-logs"
  local slug="${label// /-}"
  local logfile="$logdir/${slug}-$(date +%Y%m%d-%H%M%S).log"

  local log_saved=0
  # Best-effort: failures here must not abort the script under `set -euo pipefail`.
  if mkdir -p "$logdir" 2>/dev/null; then
    {
      echo "── ${label} (failed) ──"
      _strip_ansi < "$tmpfile"
      echo ""
    } 2>/dev/null > "$logfile" && log_saved=1 || true
  fi

  printf '    %b%s%b\n' "${C_DIM}" "$(tail -n 15 "$tmpfile" 2>/dev/null | _strip_ansi || true)" "${C_RESET}"
  if [[ "$log_saved" -eq 1 ]]; then
    printf '    %bFull log: %s%b\n' "${C_DIM}" "$logfile" "${C_RESET}"
  fi
}

# ── Step runner ─────────────────────────────────────────────────────
# Runs a command and shows its progress with wait_bg_step.
# Usage: run_step "Label" command [args...]
run_step() {
  local label="$1"
  shift

  local tmpfile
  tmpfile=$(mktemp)
  _ACTIVATION_TMPFILES+=("$tmpfile")

  local start_time
  start_time=$(date +%s)

  "$@" > "$tmpfile" 2>&1 &
  wait_bg_step "$label" $! "$start_time" "$tmpfile"
}

# Waits for a step running as a background process and reports its outcome.
# Usage: wait_bg_step "Label" <pid> <start_epoch> <logfile>
#   - Shows a braille spinner with elapsed time while the process runs.
#   - Below the spinner line, the last line of its log scrolls in-place.
#   - On completion, collapses to a single "✓ Label  Ns" or "✗ Label  Ns" line.
#   - Non-interactive: prints "... Label" while it runs, then the status line.
wait_bg_step() {
  local label="$1"
  local pid="$2"
  local start_time="$3"
  local tmpfile="$4"

  # A non-interactive shell starts background jobs with SIGINT ignored, so
  # Ctrl+C would otherwise leave the step running after activation exits.
  trap 'kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null || true; echo; exit 130' INT

  if [[ ! -t 1 ]]; then
    echo -ne "  ... ${label}"
  else
    local frame=0
    local had_output=false

    # Spinner loop
    while kill -0 "$pid" 2>/dev/null; do
      local elapsed=$(( $(date +%s) - start_time ))
      local ch="${SPINNER_FRAMES[$(( frame % ${#SPINNER_FRAMES[@]} ))]}"

      # Read last line of output
      local last_line=""
      if [[ -s "$tmpfile" ]]; then
        last_line=$(tail -n 1 "$tmpfile" 2>/dev/null)
        last_line="${last_line//$'\r'/}"
        last_line="${last_line:0:70}"
      fi

      # Redraw: clear previous output line if we had one
      if [[ "$had_output" == true ]]; then
        echo -ne "\033[A\033[2K"  # up one, clear line
      fi
      # Clear spinner line and redraw
      printf "\r\033[2K  ${C_YELLOW}%s${C_RESET} %-42s %3ds" "$ch" "$label" "$elapsed"

      # Show output preview below spinner
      if [[ -n "$last_line" ]]; then
        printf "\n\033[2K    ${C_DIM}%s${C_RESET}" "$last_line"
        had_output=true
      else
        had_output=false
      fi

      frame=$(( frame + 1 ))
      sleep 0.08
    done

    # Clear output preview line, then move back up to the spinner line
    if [[ "$had_output" == true ]]; then
      echo -ne "\r\033[2K\033[A"
    fi
  fi

  local exit_code=0
  wait "$pid" 2>/dev/null || exit_code=$?
  trap - INT
  local elapsed=$(( $(date +%s) - start_time ))

  # Final status line
  if [[ $exit_code -eq 0 ]]; then
    printf "\r\033[2K  ${C_GREEN}✓${C_RESET} %-42s %3ds\n" "$label" "$elapsed"
  else
    printf "\r\033[2K  ${C_RED}✗${C_RESET} %-42s %3ds\n" "$label" "$elapsed"
    # Save failure log and show last few lines of output on failure
    _save_failure_log "$label" "$tmpfile"
    return $exit_code
  fi
}

# Compute sha256 of a file. Portable across Linux (sha256sum) and macOS
# (shasum). Returns empty string when the file is missing or no hasher
# is available; safe to call inside `[[ ... ]]` under set -euo pipefail.
_sha256_file() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  local result=""
  if command -v sha256sum >/dev/null 2>&1; then
    result=$(sha256sum "$file" 2>/dev/null | awk '{print $1}' || true)
  elif command -v shasum >/dev/null 2>&1; then
    result=$(shasum -a 256 "$file" 2>/dev/null | awk '{print $1}' || true)
  fi
  printf '%s' "$result"
}

# Read an AMI-bake stamp file, stripping whitespace. Returns empty
# string when the stamp is missing -- which is the expected case on
# laptops and on workspaces booted from a non-baked image. Callers
# treat empty as "no match" and fall back to running the full step.
_read_ami_stamp() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  tr -d '[:space:]' < "$file" 2>/dev/null || true
}

# Inline step (instant, no spinner)
done_step() {
  local label="$1"
  printf "  ${C_GREEN}✓${C_RESET} %s\n" "$label"
}

warn_step() {
  local label="$1"
  printf "  ${C_YELLOW}⚠${C_RESET} %s\n" "$label"
}

# Resolve paths from the script's checkout, not from an inherited shell.
POSTHOG_DEV_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
POSTHOG_DEV_CACHE="$POSTHOG_DEV_ROOT/.posthog-dev"
export UV_PROJECT_ENVIRONMENT="$POSTHOG_DEV_CACHE/venv"
cd "$POSTHOG_DEV_ROOT"

# A lockfile changed during installation stays newer than the activation stamp.
_ACTIVATE_OK="$POSTHOG_DEV_CACHE/.activate-ok"
_ACTIVATION_STALE=0
if [[ ! -f "$_ACTIVATE_OK" ]]; then
  _ACTIVATION_STALE=1
else
  for _input in uv.lock pnpm-lock.yaml mise.toml hogli.yaml bin/dev-activate.sh; do
    if [[ "$_input" -nt "$_ACTIVATE_OK" ]]; then
      _ACTIVATION_STALE=1
      break
    fi
  done
fi
if [[ "$_ACTIVATION_STALE" -eq 0 ]] &&
  [[ -x "$UV_PROJECT_ENVIRONMENT/bin/python" && -x "$UV_PROJECT_ENVIRONMENT/bin/hogli" &&
     -x "$UV_PROJECT_ENVIRONMENT/bin/phrocs" ]] &&
  [[ -f node_modules/.modules.yaml && -d node_modules/.pnpm ]] &&
  [[ ! -f .env.example || -f .env ]]; then
  exit 0
fi
mkdir -p "$POSTHOG_DEV_CACHE"
rm -f "$_ACTIVATE_OK"
_ACTIVATION_STARTED="$(mktemp "$POSTHOG_DEV_CACHE/.activate-start.XXXXXX")"
_ACTIVATION_TMPFILES+=("$_ACTIVATION_STARTED")

# ── Xcode license check (macOS only) ─────────────────────────────────
# Only check when full Xcode.app is installed (not just Command Line Tools),
# since xcodebuild -license check returns non-zero for CLT-only setups too.
if [[ "$(uname -s)" == "Darwin" ]] && command -v xcodebuild >/dev/null 2>&1 \
   && [[ "$(xcode-select -p 2>/dev/null)" == /Applications/Xcode*.app/* ]]; then
  if ! xcodebuild -license check >/dev/null 2>&1; then
    warn_step "Xcode license not accepted. Run 'sudo xcodebuild -license' before building."
  fi
fi

# ── Header ──────────────────────────────────────────────────────────
_branch=$(git -C "$POSTHOG_DEV_ROOT" branch --show-current 2>/dev/null || echo "???")
echo -e "\n${C_CYAN}PostHog dev${C_RESET} ${C_DIM}── ${_branch}${C_RESET}\n"

_activation_start=$(date +%s)

# Start independent builds in parallel, but sync Python before generating completions.
# A baked lockfile hash can skip installs. phrocs uses make timestamps so new source still triggers a rebuild.
_PNPM_LOCK="$POSTHOG_DEV_ROOT/pnpm-lock.yaml"
_UV_LOCK="$POSTHOG_DEV_ROOT/uv.lock"

_PNPM_BAKED=$(_read_ami_stamp /etc/posthog-coder-ami-pnpm-stamp)
_UV_BAKED=$(_read_ami_stamp /etc/posthog-coder-ami-uv-stamp)

_PNPM_CURRENT=$(_sha256_file "$_PNPM_LOCK")
_UV_CURRENT=$(_sha256_file "$_UV_LOCK")

# A matching bake stamp is not enough: fresh worktrees still need the install outputs.
_PNPM_SKIP=0
[[ -n "$_PNPM_BAKED" && -n "$_PNPM_CURRENT" && "$_PNPM_BAKED" == "$_PNPM_CURRENT" && -d "$POSTHOG_DEV_ROOT/node_modules/.pnpm" ]] && _PNPM_SKIP=1

# pnpm can reuse addons built for another Node ABI. Inspect re2 without running it outside the sandbox.
_PNPM_COMMAND="pnpm install"
_RE2_BINARY="$POSTHOG_DEV_ROOT/nodejs/node_modules/re2/build/Release/re2.node"
_NODE_ABI="$(node -p process.versions.modules 2>/dev/null || true)"
if [[ -f "$_RE2_BINARY" && -n "$_NODE_ABI" ]] &&
  ! grep -aqE "node_register_module_v${_NODE_ABI}([^0-9]|\$)" "$_RE2_BINARY"; then
  _PNPM_COMMAND="pnpm install && pnpm -r rebuild re2 node-rdkafka lz4 cpu-features"
  _PNPM_SKIP=0
fi
_UV_SKIP=0
[[ -n "$_UV_BAKED" && -n "$_UV_CURRENT" && "$_UV_BAKED" == "$_UV_CURRENT" && -x "$UV_PROJECT_ENVIRONMENT/bin/python" ]] && _UV_SKIP=1

# Seed git settings before the sandbox blocks writes to .git/config.
git -C "$POSTHOG_DEV_ROOT" config --get blame.ignoreRevsFile >/dev/null 2>&1 ||
  git -C "$POSTHOG_DEV_ROOT" config blame.ignoreRevsFile .git-blame-ignore-revs >/dev/null 2>&1 ||
  true
# Read local config so a global core.hooksPath cannot suppress seeding .husky.
git -C "$POSTHOG_DEV_ROOT" config --local --get core.hooksPath >/dev/null 2>&1 ||
  git -C "$POSTHOG_DEV_ROOT" config core.hooksPath .husky >/dev/null 2>&1 ||
  true

# Sandbox macOS installs because dependencies can run build hooks. A shell
# POSTHOG_DEV_SANDBOX setting wins over .env.local, which mise does not load.
_DEV_SANDBOX_INSTALLS=0
if [[ "$(uname -s)" == "Darwin" && -x "$POSTHOG_DEV_ROOT/bin/dev-sandbox" ]]; then
  _DEV_SANDBOX_INSTALLS=1
  if [[ "${POSTHOG_DEV_SANDBOX:-}" == "0" ]]; then
    _DEV_SANDBOX_INSTALLS=0
  elif [[ -z "${POSTHOG_DEV_SANDBOX:-}" ]] && grep -qE "^[[:space:]]*POSTHOG_DEV_SANDBOX=0[[:space:]]*$" "$POSTHOG_DEV_ROOT/.env.local" 2>/dev/null; then
    _DEV_SANDBOX_INSTALLS=0
  fi
fi

if [[ "$_PNPM_SKIP" -eq 0 ]]; then
  _BG_PNPM_LOG=$(mktemp)
  _ACTIVATION_TMPFILES+=("$_BG_PNPM_LOG")
  if [[ "$_DEV_SANDBOX_INSTALLS" -eq 1 ]]; then
    ( "$POSTHOG_DEV_ROOT/bin/dev-sandbox" "$_PNPM_COMMAND" ) >"$_BG_PNPM_LOG" 2>&1 &
  else
    ( bash -c "$_PNPM_COMMAND" ) >"$_BG_PNPM_LOG" 2>&1 &
  fi
  _BG_PNPM_PID=$!
  _BG_PNPM_START=$(date +%s)
fi

_BG_PHROCS_LOG=$(mktemp)
_ACTIVATION_TMPFILES+=("$_BG_PHROCS_LOG")
( make -C "$POSTHOG_DEV_ROOT/tools/phrocs" build ) >"$_BG_PHROCS_LOG" 2>&1 &
_BG_PHROCS_PID=$!
_BG_PHROCS_START=$(date +%s)

# ── Step 1: Python packages (must run before hogli — it needs Click) ─
if [[ "$_UV_SKIP" -eq 1 ]]; then
  done_step "Python packages (cached)"
elif [[ "$_DEV_SANDBOX_INSTALLS" -eq 1 ]]; then
  run_step "Python packages" "$POSTHOG_DEV_ROOT/bin/dev-sandbox" "uv sync"
else
  run_step "Python packages" uv sync
fi

# Expose hogli on PATH via the uv-managed venv
if [[ -d "$UV_PROJECT_ENVIRONMENT/bin" ]]; then
  ln -sf "$POSTHOG_DEV_ROOT/bin/hogli" "$UV_PROJECT_ENVIRONMENT/bin/hogli"
fi

# ── Background housekeeping (hogli watch) ───────────────────────────
# Runs the daily stale worktree cleanup and stops an unused local ClickHouse.
# One watcher runs per machine, so skip the spawn when the pid in its lock file is alive.
# POSTHOG_WATCH=0 opts out of all of it; POSTHOG_WORKTREES_AUTOCLEAN=0 and
# POSTHOG_CLICKHOUSE_IDLE_STOP_MINUTES=0 turn off one job each.
_WATCH_PID="$(cat "$HOME/.config/posthog/watch.lock" 2>/dev/null || true)"
_WATCH_ALIVE=0
if [[ -n "$_WATCH_PID" ]] && kill -0 "$_WATCH_PID" 2>/dev/null; then
  _WATCH_ALIVE=1
fi
if [[ "${POSTHOG_WATCH:-1}" != "0" ]] && [[ -z "${CI:-}" ]] && [[ -x "$UV_PROJECT_ENVIRONMENT/bin/python" ]] \
  && [[ "$_WATCH_ALIVE" == "0" ]]; then
  mkdir -p "$HOME/.cache/posthog"
  "$UV_PROJECT_ENVIRONMENT/bin/python" -P -m hogli watch >>"$HOME/.cache/posthog/watch.log" 2>&1 &
  disown
fi
unset _WATCH_PID _WATCH_ALIVE

HOGLI_COMPLETION_DIR="$POSTHOG_DEV_CACHE/completions"
mkdir -p "$HOGLI_COMPLETION_DIR"
if [[ -d "$UV_PROJECT_ENVIRONMENT/bin" ]] && {
  [[ ! -s "$HOGLI_COMPLETION_DIR/hogli.bash" || ! -s "$HOGLI_COMPLETION_DIR/_hogli" ]] ||
    [[ "$POSTHOG_DEV_ROOT/hogli.yaml" -nt "$HOGLI_COMPLETION_DIR/_hogli" ]] ||
    [[ "$POSTHOG_DEV_ROOT/tools/hogli/src/hogli/manifest.py" -nt "$HOGLI_COMPLETION_DIR/_hogli" ]] ||
    [[ "$POSTHOG_DEV_ROOT/tools/hogli/src/hogli/completion.py" -nt "$HOGLI_COMPLETION_DIR/_hogli" ]]
}; then
  "$UV_PROJECT_ENVIRONMENT/bin/python" \
    -m hogli.completion --shell bash > "$HOGLI_COMPLETION_DIR/hogli.bash" 2>/dev/null || true
  "$UV_PROJECT_ENVIRONMENT/bin/python" \
    -m hogli.completion --shell zsh > "$HOGLI_COMPLETION_DIR/_hogli" 2>/dev/null || true
fi

# Generate hogli man page into the active environment so `man hogli` works. The page also
# documents commands defined in Python, so it is regenerated in the background each time
# instead of making activation wait for it.
HOGLI_MANPAGE_DIR="$UV_PROJECT_ENVIRONMENT/share/man/man1"
if [[ -d "$UV_PROJECT_ENVIRONMENT/bin" ]]; then
  (
    mkdir -p "$HOGLI_MANPAGE_DIR"
    "$UV_PROJECT_ENVIRONMENT/bin/python" \
      "$POSTHOG_DEV_ROOT/tools/hogli/scripts/generate_man_page.py" \
      --output "$HOGLI_MANPAGE_DIR/hogli.1"
  ) >/dev/null 2>&1 &
  disown
fi

# ── Step 1b: Build phrocs from source ─────────────────────────────
wait_bg_step "Build phrocs" "$_BG_PHROCS_PID" "$_BG_PHROCS_START" "$_BG_PHROCS_LOG"
if [[ -f "$POSTHOG_DEV_ROOT/tools/phrocs/dist/phrocs" && -d "$UV_PROJECT_ENVIRONMENT/bin" ]]; then
  ln -sf "$POSTHOG_DEV_ROOT/tools/phrocs/dist/phrocs" "$UV_PROJECT_ENVIRONMENT/bin/phrocs"
fi

# ── Step 2: Node packages ──────────────────────────────────────────
if [[ "$_PNPM_SKIP" -eq 1 ]]; then
  done_step "Node packages (cached)"
else
  wait_bg_step "Node packages" "$_BG_PNPM_PID" "$_BG_PNPM_START" "$_BG_PNPM_LOG"
fi

# ── Step 3: /etc/hosts ──────────────────────────────────────────────
POSTHOG_HOSTS="127.0.0.1 db redis7 kafka clickhouse clickhouse-coordinator objectstorage seaweedfs temporal # posthog"
if grep -qF "$POSTHOG_HOSTS" /etc/hosts; then
  done_step "System hosts"
else
  echo ""
  echo -e "  ${C_YELLOW}┃${C_RESET} ${C_YELLOW}${C_BOLD}Action required${C_RESET}"
  echo -e "  ${C_YELLOW}┃${C_RESET}"
  echo -e "  ${C_YELLOW}┃${C_RESET} PostHog services need hostnames in /etc/hosts."
  echo -e "  ${C_YELLOW}┃${C_RESET} Copy and run this to update them:"
  echo -e "  ${C_YELLOW}┃${C_RESET}"
  echo -e "  ${C_YELLOW}┃${C_RESET}   ${C_DIM}sudo sed -i.bak '/clickhouse-coordinator objectstorage/d' /etc/hosts; echo '${POSTHOG_HOSTS}' | sudo tee -a /etc/hosts${C_RESET}"
  echo -e "  ${C_YELLOW}┃${C_RESET}"
  echo ""
fi

# The interactive mise hook can run before .env exists on a fresh checkout.
if [[ ! -f .env && -f .env.example ]]; then
  cp .env.example .env
fi

_activation_end=$(date +%s)
_activation_time=$(( _activation_end - _activation_start ))
echo -e "\n${C_DIM}Ready in ${_activation_time}s${C_RESET}"

touch -r "$_ACTIVATION_STARTED" "$_ACTIVATE_OK"
