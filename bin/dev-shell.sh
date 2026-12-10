# shellcheck shell=bash

[[ $- == *i* ]] || return 0

if [[ -n "${BASH_VERSION:-}" && -f "$HOGGIUM_DEV_CACHE/completions/hogli.bash" ]]; then
    source "$HOGGIUM_DEV_CACHE/completions/hogli.bash"
elif [[ -n "${ZSH_VERSION:-}" && -f "$HOGGIUM_DEV_CACHE/completions/_hogli" ]]; then
    fpath=("$HOGGIUM_DEV_CACHE/completions" "${fpath[@]}")
    if ! command -v compdef >/dev/null 2>&1; then
        autoload -Uz compinit && compinit -i
    fi
    autoload -Uz _hogli
    compdef _hogli hogli
fi
source "$HOGGIUM_DEV_ROOT/bin/phw" >/dev/null
source "$HOGGIUM_DEV_ROOT/bin/dev-sandbox-shims"
