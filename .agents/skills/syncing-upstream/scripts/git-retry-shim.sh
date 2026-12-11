#!/usr/bin/env bash
# Build a GIT_EXEC_PATH directory whose `git` retries while another process holds index.lock.
# Usage: scripts/git-retry-shim.sh [dir]   (default /tmp/gitexec)
# Then:  GIT_EXEC_PATH=<dir> /usr/bin/git commit -F <message-file>
set -euo pipefail

dir=${1:-/tmp/gitexec}
real_git=${REAL_GIT:-/usr/bin/git}
core=$("$real_git" --exec-path)

rm -rf -- "$dir"
mkdir -p -- "$dir"
for entry in "$core"/*; do
    name=${entry##*/}
    [[ $name == git ]] || ln -s -- "$entry" "$dir/$name"
done

cat >"$dir/git" <<SHIM
#!/usr/bin/env bash
# Retry only when the failure is an index.lock collision. Pass every other result through.
err=\$(mktemp)
trap 'rm -f -- "\$err"' EXIT
for _ in \$(seq 1 60); do
    rc=0
    "$real_git" "\$@" 2>"\$err" || rc=\$?
    if [[ \$rc -eq 0 ]]; then
        cat -- "\$err" >&2
        exit 0
    fi
    if ! grep -q 'index.lock' "\$err"; then
        cat -- "\$err" >&2
        exit "\$rc"
    fi
    sleep "0.\$((RANDOM % 9 + 1))"
done
cat -- "\$err" >&2
exit "\$rc"
SHIM
chmod +x -- "$dir/git"
printf '%s\n' "$dir"
