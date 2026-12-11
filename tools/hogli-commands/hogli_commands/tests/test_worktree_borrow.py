from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

HELPER = Path(__file__).resolve().parents[4] / "bin" / "helpers" / "worktree-borrow.sh"
LOCK = "lock v2\n"
BORROW_VARIABLES = ("VIRTUAL_ENV", "UV_PROJECT_ENVIRONMENT", "UV_NO_SYNC", "POSTHOG_BORROW_NODE")


def _git(cwd: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def clones(tmp_path: Path) -> tuple[Path, Path]:
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "master")
    for lockfile in ("pnpm-lock.yaml", "uv.lock"):
        (main / lockfile).write_text(LOCK)
    _git(main, "add", ".")
    _git(main, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--no-verify", "-m", "init")
    (main / "node_modules" / ".pnpm").mkdir(parents=True)
    (main / ".hoggium-dev" / "venv").mkdir(parents=True)
    worktree = tmp_path / "worktree"
    _git(main, "worktree", "add", "-q", "--detach", str(worktree))
    return main, worktree


def _borrow(worktree: Path) -> str:
    script = (
        f'. "{HELPER}"; posthog_worktree_borrow all; echo "node=${{POSTHOG_BORROW_NODE:-0}} venv=${{VIRTUAL_ENV:+1}}"'
    )
    env = {key: value for key, value in os.environ.items() if key not in BORROW_VARIABLES}
    result = subprocess.run(["sh", "-c", script], cwd=worktree, env=env, check=True, capture_output=True, text=True)
    return result.stdout.strip()


@pytest.mark.parametrize(
    "files, expected",
    [
        ({}, "node=1 venv=1"),
        ({"node_modules/.pnpm/lock.yaml": LOCK}, "node=1 venv=1"),
        ({"node_modules/.pnpm/lock.yaml": "lock v3\n"}, "node=0 venv=1"),
    ],
    ids=["no_installed_copy", "install_finished", "node_installed_by_hand_from_another_lockfile"],
)
def test_borrow_lends_only_what_the_main_clone_finished_installing(
    clones: tuple[Path, Path], files: dict[str, str], expected: str
) -> None:
    main, worktree = clones
    for relative, content in files.items():
        (main / relative).write_text(content)

    assert _borrow(worktree) == expected
