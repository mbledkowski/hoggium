from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from click.testing import CliRunner
from hogli.cli import cli

runner = CliRunner()


def test_wait_command_registered() -> None:
    result = runner.invoke(cli, ["wait", "--help"])

    assert result.exit_code == 0
    assert "Block until the detached dev stack is ready" in result.output


def test_stop_command_registered() -> None:
    result = runner.invoke(cli, ["stop", "--help"])

    assert result.exit_code == 0
    assert "Stop the detached dev stack processes" in result.output


def test_up_command_registered_as_start_alias() -> None:
    result = runner.invoke(cli, ["up", "--help"])

    assert result.exit_code == 0
    assert "Alias for `hogli start`" in result.output


def test_down_command_registered_as_stop_alias() -> None:
    result = runner.invoke(cli, ["down", "--help"])

    assert result.exit_code == 0
    assert "Alias for `hogli stop`" in result.output


def test_up_forwards_detached_flag_to_start_script(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_run(command, **kwargs) -> None:
        captured["command"] = command
        captured["kwargs"] = kwargs

    monkeypatch.setattr("hogli.command_types._run", fake_run)

    result = runner.invoke(cli, ["up", "-d"])

    assert result.exit_code == 0
    command = captured["command"]
    assert command[0].endswith("/bin/start")
    assert command[1:] == ["-d"]


def test_wait_forwards_args_and_preserves_exit_code(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_run(command, **kwargs) -> None:
        captured["command"] = command
        captured["kwargs"] = kwargs
        raise SystemExit(3)

    monkeypatch.setattr("hogli.command_types._run", fake_run)

    result = runner.invoke(cli, ["wait", "--timeout", "1", "--json"])

    assert result.exit_code == 3
    assert captured["command"] == ["phrocs", "wait", "--timeout", "1", "--json"]
    assert captured["kwargs"]["preserve_exit_code"] is True


def test_stop_forwards_timeout_and_preserves_exit_code(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_run(command, **kwargs) -> None:
        captured["command"] = command
        captured["kwargs"] = kwargs
        raise SystemExit(2)

    monkeypatch.setattr("hogli.command_types._run", fake_run)

    result = runner.invoke(cli, ["stop", "--timeout", "42"])

    assert result.exit_code == 2
    assert captured["command"] == ["phrocs", "stop", "--timeout", "42"]
    assert captured["kwargs"]["preserve_exit_code"] is True


def test_down_forwards_timeout_and_preserves_exit_code(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_run(command, **kwargs) -> None:
        captured["command"] = command
        captured["kwargs"] = kwargs
        raise SystemExit(2)

    monkeypatch.setattr("hogli.command_types._run", fake_run)

    result = runner.invoke(cli, ["down", "--timeout", "42"])

    assert result.exit_code == 2
    assert captured["command"] == ["phrocs", "stop", "--timeout", "42"]
    assert captured["kwargs"]["preserve_exit_code"] is True


@pytest.mark.parametrize(
    ("mode", "generated", "args", "sandbox", "error"),
    [
        ("broken", None, (), "0", "docker-buildx: metadata error"),
        ("broken", None, ("-d",), "0", "docker-buildx: metadata error"),
        ("missing", None, (), "0", "Buildx is missing"),
        ("down", None, (), "0", "Cannot check Docker Buildx"),
        ("ok", None, (), "0", ""),
        ("broken", None, ("--custom", "custom.yaml"), "0", ""),
        ("broken", None, (), "1", ""),
        ("broken", "procs:\n  frontend:\n    shell: frontend\n", (), "0", ""),
        ("broken", "procs:\n  docker-compose:\n    autostart: false\n", (), "0", ""),
        ("broken", "procs:\n  docker-compose:\n    shell: docker compose up\n", (), "0", "metadata error"),
    ],
)
def test_start_checks_buildx_only_when_starting_compose(
    tmp_path: Path, mode: str, generated: str | None, args: tuple[str, ...], sandbox: str, error: str
) -> None:
    scripts = tmp_path / "bin"
    scripts.mkdir()
    shutil.copyfile(Path(__file__).resolve().parents[4] / "bin/start", scripts / "start")
    for name in ("awk", "dirname", "flock", "realpath", "rm", "uname"):
        executable = shutil.which(name)
        assert executable is not None, f"{name} is required by bin/start"
        (scripts / name).symlink_to(executable)

    for name, script in {
        "docker": """\
case "$1:$DOCKER_MODE" in
    info:broken) echo '/example/cli-plugins/docker-buildx: metadata error' ;;
    info:missing) ;;
    info:down) echo 'Docker daemon is unavailable' >&2; exit 1 ;;
    info:ok) echo ok ;;
    buildx:*) echo 'github.com/docker/buildx v0.39.1' ;;
    *) exit 2 ;;
esac
""",
        "hogli": "exit 0\n",
        "phrocs": "echo 'process manager started'\n",
        "download-mmdb": "exit 0\n",
    }.items():
        path = scripts / name
        path.write_text(f"#!/bin/sh\n{script}")
        path.chmod(0o755)
    if generated is not None:
        config = tmp_path / ".posthog/.generated/mprocs.yaml"
        config.parent.mkdir(parents=True)
        config.write_text(generated)

    result = subprocess.run(
        ["/bin/bash", "bin/start", *args],
        cwd=tmp_path,
        env={
            "PATH": str(scripts),
            "HOME": str(tmp_path),
            "DOCKER_MODE": mode,
            "HOGLI_SKIP_PREVIEW_CHECK": "1",
            "POSTHOG_WATCH": "0",
            "POSTHOG_SANDBOX": sandbox,
        },
        capture_output=True,
        text=True,
        timeout=5,
    )
    if error:
        assert result.returncode == 1
        assert error in result.stderr
        assert "process manager started" not in result.stdout
    else:
        assert result.returncode == 0, result.stderr
        assert "process manager started" in result.stdout
