import os
import re
import json
import stat
import shutil
import tempfile
import subprocess
from pathlib import Path

import unittest


class TestRenderHobbyCompose(unittest.TestCase):
    def test_deployment_values_preserve_container_variables(self) -> None:
        renderer = Path(__file__).resolve().parents[1] / "helpers" / "render-hobby-compose.sh"
        deployment = {
            "DOMAIN": "example.com",
            "POSTHOG_SECRET": "example-secret",
            "ENCRYPTION_SALT_KEYS": "example-salt",
            "REGISTRY_URL": "example/posthog",
            "POSTHOG_APP_TAG": "example-tag",
            "TLS_BLOCK": "tls internal",
        }
        container_script = """TIMEOUT=60
ELAPSED=0
ELAPSED=$$((ELAPSED + 2))
[ $$ELAPSED -lt $$TIMEOUT ] || exit 1
TOPICS="example_events example_logs"
for topic in $$TOPICS; do
    printf '%s\n' "$$topic"
done
printf '%s\n' "$${ELAPSED}s"
"""
        deployment_template = "\n".join("${" + key + "}" for key in deployment) + "\n"
        compose_default = "${OPTIONAL_SETTING:-fallback}\n"
        for polluted in (False, True):
            with self.subTest(exported_container_variables=polluted):
                env = {"PATH": os.environ["PATH"], **deployment}
                if polluted:
                    env.update(dict.fromkeys(("TOPICS", "topic", "ELAPSED", "TIMEOUT"), "unexpected"))
                rendered = subprocess.run(
                    ["bash", str(renderer)],
                    input=deployment_template + compose_default + container_script,
                    text=True,
                    capture_output=True,
                    check=True,
                    env=env,
                ).stdout
                self.assertEqual(
                    rendered,
                    "\n".join(deployment.values()) + "\n" + compose_default + container_script,
                )
                command = rendered.split(compose_default, 1)[1].replace("$$", "$")
                result = subprocess.run(["sh", "-c", command], text=True, capture_output=True, check=True, env=env)
                self.assertEqual(result.stdout.splitlines(), ["example_events", "example_logs", "2s"])

    def test_object_storage_keys_come_from_env(self) -> None:
        compose = Path(__file__).resolve().parents[2] / "docker-compose.hobby.yml"
        # A default value would let an install start without keys of its own.
        references = re.findall(
            r"(?<!\$)\$\{(OBJECT_STORAGE_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY))([^}]*)\}", compose.read_text()
        )
        self.assertTrue(references)
        for name, modifier in references:
            self.assertTrue(modifier.startswith(":?"), f"${{{name}{modifier}}} must fail without the key")

        install_keys = {
            "OBJECT_STORAGE_ACCESS_KEY_ID": "install-access-key",
            "OBJECT_STORAGE_SECRET_ACCESS_KEY": "install-secret-key",
        }
        # Ignore a local .env, so only the values below fill in the file.
        result = subprocess.run(
            ["docker", "compose", "-f", str(compose), "--env-file", os.devnull, "config", "--format", "json"],
            text=True,
            capture_output=True,
            env={"PATH": os.environ["PATH"], **install_keys},
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        services = json.loads(result.stdout)["services"]
        for service in ("web", "objectstorage"):
            environment = services[service]["environment"]
            self.assertEqual({key: environment.get(key) for key in install_keys}, install_keys)
        # Services that extend docker-compose.base.yml also get the shared keys from .env.services,
        # unless the hobby file overrides them.
        shared = sorted(
            f"{name}: {key}"
            for name, service in services.items()
            for key, value in (service.get("environment") or {}).items()
            if "object_storage_root" in (value or "")
        )
        self.assertEqual(shared, [])

    def test_mirror_overrides_clear_only_mirrored_builds_and_preserve_local_builds(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        compose = repo_root / "docker-compose.hobby.yml"
        mirror_app = repo_root / "docker-compose.hobby.mirror-app.yml"
        mirror_node = repo_root / "docker-compose.hobby.mirror-node.yml"

        base_env = {
            "PATH": os.environ["PATH"],
            "OBJECT_STORAGE_ACCESS_KEY_ID": "install-access-key",
            "OBJECT_STORAGE_SECRET_ACCESS_KEY": "install-secret-key",
            "REGISTRY_URL": "registry.example.com/hoggium",
            "POSTHOG_APP_TAG": "v1.2.3",
            "NODE_IMAGES_REGISTRY_URL": "registry.example.com/hoggium-node",
            "POSTHOG_NODE_TAG": "v1.2.3",
        }

        def load_services(*files: Path, env: dict[str, str]) -> dict:
            cmd = ["docker", "compose"]
            for f in files:
                cmd.extend(["-f", str(f)])
            cmd.extend(["--env-file", os.devnull, "config", "--format", "json"])
            res = subprocess.run(cmd, text=True, capture_output=True, env=env)
            self.assertEqual(res.returncode, 0, res.stderr)
            return json.loads(res.stdout)["services"]

        default_services = load_services(compose, env=base_env)
        app_services = sorted(
            name for name, svc in default_services.items() if svc.get("image") == "registry.example.com/hoggium:v1.2.3"
        )
        node_services = sorted(
            name
            for name, svc in default_services.items()
            if svc.get("image") == "registry.example.com/hoggium-node:v1.2.3"
        )
        local_only_buildable = sorted(
            name
            for name, svc in default_services.items()
            if "build" in svc and name not in app_services and name not in node_services
        )
        self.assertEqual(app_services, ["temporal-django-worker", "web", "worker"])
        self.assertTrue(len(node_services) >= 7, node_services)
        self.assertIn("capture", local_only_buildable)
        self.assertIn("feature-flags", local_only_buildable)
        self.assertIn("livestream", local_only_buildable)
        self.assertIn("rust-node-toolchain", local_only_buildable)

        for name in app_services + node_services + local_only_buildable:
            self.assertIn("build", default_services[name], f"{name} must remain buildable in source mode")

        app_mirrored = load_services(compose, mirror_app, env=base_env)
        for name in app_services:
            self.assertNotIn("build", app_mirrored[name], f"{name} must not build in Django mirror mode")
            self.assertEqual(app_mirrored[name].get("pull_policy"), "missing")
        for name in node_services + local_only_buildable:
            self.assertIn("build", app_mirrored[name], f"{name} must still build when only Django is mirrored")

        node_mirrored = load_services(compose, mirror_node, env=base_env)
        for name in node_services:
            self.assertNotIn("build", node_mirrored[name], f"{name} must not build in Node mirror mode")
            self.assertEqual(node_mirrored[name].get("pull_policy"), "missing")
        for name in app_services + local_only_buildable:
            self.assertIn("build", node_mirrored[name], f"{name} must still build when only Node is mirrored")

        both_mirrored = load_services(compose, mirror_app, mirror_node, env=base_env)
        for name in app_services + node_services:
            self.assertNotIn("build", both_mirrored[name], f"{name} must not build when mirrored")
            self.assertEqual(both_mirrored[name].get("pull_policy"), "missing")
        for name in local_only_buildable:
            self.assertIn("build", both_mirrored[name], f"{name} must still build locally in dual mirror mode")

    def test_persisted_compose_file_applies_to_bare_compose_and_preserves_user_override(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        compose_bins: list[list[str]] = [["docker", "compose"]]
        pinned = Path("/tmp/hobby-qa-bin/docker-compose-v2.33.1")
        if pinned.is_file() and os.access(pinned, os.X_OK):
            compose_bins.append([str(pinned)])

        with tempfile.TemporaryDirectory() as tmp:
            install_dir = Path(tmp)
            shutil.copy(repo_root / "docker-compose.base.yml", install_dir / "docker-compose.base.yml")
            shutil.copy(repo_root / ".env.services", install_dir / ".env.services")
            shutil.copy(repo_root / "docker-compose.hobby.yml", install_dir / "docker-compose.yml")
            shutil.copy(
                repo_root / "docker-compose.hobby.mirror-app.yml", install_dir / "docker-compose.mirror-app.yml"
            )
            shutil.copy(
                repo_root / "docker-compose.hobby.mirror-node.yml", install_dir / "docker-compose.mirror-node.yml"
            )
            (install_dir / "docker-compose.override.yml").write_text(
                "services:\n  web:\n    labels:\n      com.example.custom_override: 'preserved'\n"
            )
            (install_dir / ".env").write_text(
                "\n".join(
                    [
                        "DOMAIN=example.com",
                        "POSTHOG_SECRET=secret",
                        "ENCRYPTION_SALT_KEYS=0123456789abcdef0123456789abcdef",
                        "OBJECT_STORAGE_ACCESS_KEY_ID=install-access-key",
                        "OBJECT_STORAGE_SECRET_ACCESS_KEY=install-secret-key",
                        "REGISTRY_URL=ghcr.io/mbledkowski/hoggium",
                        "POSTHOG_APP_TAG=v1.2.3",
                        "NODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node",
                        "POSTHOG_NODE_TAG=v1.2.3",
                        "COMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml:docker-compose.override.yml",
                    ]
                )
                + "\n"
            )

            for cmd_prefix in compose_bins:
                with self.subTest(compose_cmd=" ".join(cmd_prefix)):
                    res = subprocess.run(
                        [*cmd_prefix, "config", "--format", "json"],
                        cwd=install_dir,
                        text=True,
                        capture_output=True,
                        env={"PATH": os.environ["PATH"]},
                    )
                    self.assertEqual(res.returncode, 0, res.stderr)
                    services = json.loads(res.stdout)["services"]
                    for name in ("web", "worker", "temporal-django-worker"):
                        self.assertNotIn("build", services[name], f"{name} must not build on bare compose")
                        self.assertEqual(services[name].get("pull_policy"), "missing")
                        self.assertEqual(services[name].get("image"), "ghcr.io/mbledkowski/hoggium:v1.2.3")
                    for name in ("plugins", "ingestion-general", "recording-api"):
                        self.assertNotIn("build", services[name], f"{name} must not build on bare compose")
                        self.assertEqual(services[name].get("pull_policy"), "missing")
                        self.assertEqual(services[name].get("image"), "ghcr.io/mbledkowski/hoggium-node:v1.2.3")
                    self.assertEqual(
                        (services["web"].get("labels") or {}).get("com.example.custom_override"),
                        "preserved",
                    )
                    self.assertIn("build", services["capture"])

    def test_upgrade_hobby_shell_precedence_and_compose_file_persistence(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        upgrade_script = repo_root / "bin" / "upgrade-hobby"

        def run_upgrade_scenario(
            initial_env: str,
            extra_env: dict[str, str] | None = None,
            create_override: bool = False,
        ) -> tuple[dict[str, str], list[str], Path]:
            tmp = Path(tempfile.mkdtemp(prefix="upgrade-hobby-test-"))
            self.addCleanup(shutil.rmtree, tmp, True)
            install_dir = tmp / "install"
            checkout_dir = install_dir / "posthog"
            (checkout_dir / "bin" / "helpers").mkdir(parents=True)
            (install_dir / "share").mkdir()
            (install_dir / "compose").mkdir()
            (install_dir / "share" / "GeoLite2-City.mmdb").write_text("dummy")
            shutil.copy(repo_root / "docker-compose.base.yml", checkout_dir / "docker-compose.base.yml")
            shutil.copy(repo_root / "docker-compose.hobby.yml", checkout_dir / "docker-compose.hobby.yml")
            shutil.copy(
                repo_root / "docker-compose.hobby.mirror-app.yml", checkout_dir / "docker-compose.hobby.mirror-app.yml"
            )
            shutil.copy(
                repo_root / "docker-compose.hobby.mirror-node.yml",
                checkout_dir / "docker-compose.hobby.mirror-node.yml",
            )
            shutil.copy(repo_root / ".env.services", checkout_dir / ".env.services")
            shutil.copy(
                repo_root / "bin" / "helpers" / "render-hobby-compose.sh",
                checkout_dir / "bin" / "helpers" / "render-hobby-compose.sh",
            )
            if create_override:
                (install_dir / "docker-compose.override.yml").write_text(
                    "services:\n  web:\n    labels:\n      com.example.user: 'yes'\n"
                )
            (install_dir / ".env").write_text(initial_env)

            mock_bin = tmp / "bin"
            mock_bin.mkdir()
            log_file = tmp / "calls.log"

            def write_mock(name: str, body: str) -> None:
                p = mock_bin / name
                p.write_text("#!/usr/bin/env bash\n" + body)
                p.chmod(p.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

            write_mock(
                "docker",
                """
if [ "$1" = "volume" ] && [ "$2" = "ls" ]; then
    if [ "$3" = "-q" ]; then
        printf 'clickhouse-data\\npostgres-data\\n'
    else
        printf 'DRIVER VOLUME NAME\\nlocal clickhouse-data\\nlocal postgres-data\\n'
    fi
    exit 0
fi
if [ "$1" = "info" ]; then
    echo "/tmp"
    exit 0
fi
if [ "$1" = "buildx" ] && [ "$2" = "version" ]; then
    echo "github.com/docker/buildx v0.30.0"
    exit 0
fi
exit 0
""",
            )
            write_mock(
                "docker-compose",
                f"""
if [ "$1" = "exec" ] && [ "$2" = "-T" ] && [ "$3" = "db" ]; then
    if printf '%s' "$*" | grep -q "server_version_num"; then
        echo "150000"
        exit 0
    fi
    if printf '%s' "$*" | grep -q "posthog_batchexport"; then
        echo "0"
        exit 0
    fi
    exit 0
fi
echo "docker-compose $*" >> "{log_file}"
exit 0
""",
            )
            write_mock(
                "git",
                """
if [ "$1" = "remote" ] && [ "$2" = "get-url" ]; then
    echo "https://github.com/mbledkowski/hoggium.git"
    exit 0
fi
exit 0
""",
            )
            write_mock("git-lfs", "exit 0\n")
            write_mock(
                "sudo",
                """
if [ "$1" = "rm" ] || [ "$1" = "curl" ] || [ "$1" = "chmod" ]; then
    exit 0
fi
exec "$@"
""",
            )
            write_mock("df", "printf 'Use%%\\n10%%\\n'\n")
            write_mock("curl", "exit 0\n")
            write_mock("brotli", "exit 0\n")

            run_env = {
                "PATH": f"{mock_bin}:{os.environ['PATH']}",
                "HOME": str(tmp),
                "SKIP_ASYNC_MIGRATIONS_GUARD": "1",
            }
            if extra_env:
                run_env.update(extra_env)

            res = subprocess.run(
                ["bash", str(upgrade_script)],
                cwd=install_dir,
                input="y\nn\n",
                text=True,
                capture_output=True,
                env=run_env,
            )
            self.assertEqual(res.returncode, 0, f"stdout:\n{res.stdout}\nstderr:\n{res.stderr}")

            env_map: dict[str, str] = {}
            for line in (install_dir / ".env").read_text().splitlines():
                if "=" in line and not line.lstrip().startswith("#"):
                    k, v = line.split("=", 1)
                    env_map[k] = v.strip("\"'")
            calls = log_file.read_text().splitlines() if log_file.exists() else []
            return env_map, calls, install_dir

        base_env = (
            "DOMAIN=example.com\n"
            "POSTHOG_SECRET=secret\n"
            "ENCRYPTION_SALT_KEYS=0123456789abcdef0123456789abcdef\n"
            "CDP_SEALED_STATE_KEYS=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\n"
            "BROWSERLESS_SECRET=b\n"
            "INTERNAL_REQUEST_TOKEN=i\n"
            "RECORDING_API_JWT_SECRET=r\n"
            "OBJECT_STORAGE_ACCESS_KEY_ID=key123\n"
            "OBJECT_STORAGE_SECRET_ACCESS_KEY=sec123\n"
            "OBJECT_STORAGE_MINIO_REMOVED=1\n"
            'CADDY_HOST="example.com, http://, https://"\n'
            "CADDY_TLS_BLOCK=\n"
            "BATCH_EXPORTS_ENABLED=false\n"
        )

        env_map, calls, install_dir = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL='ghcr.io/mbledkowski/hoggium'\n"
            + 'NODE_IMAGES_REGISTRY_URL="ghcr.io/mbledkowski/hoggium-node"\n'
            + "POSTHOG_APP_TAG=old-app\n"
            + "POSTHOG_NODE_TAG=old-node\n",
            extra_env={"POSTHOG_APP_TAG": "new-app", "POSTHOG_NODE_TAG": "new-node"},
            create_override=True,
        )
        self.assertEqual(env_map["REGISTRY_URL"], "ghcr.io/mbledkowski/hoggium")
        self.assertEqual(env_map["NODE_IMAGES_REGISTRY_URL"], "ghcr.io/mbledkowski/hoggium-node")
        self.assertEqual(env_map["POSTHOG_APP_TAG"], "new-app")
        self.assertEqual(env_map["POSTHOG_NODE_TAG"], "new-node")
        self.assertEqual(
            env_map["COMPOSE_FILE"],
            "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml:docker-compose.override.yml",
        )
        self.assertIn(
            "docker-compose -f docker-compose.yml -f docker-compose.mirror-app.yml -f docker-compose.mirror-node.yml -f docker-compose.override.yml pull --ignore-buildable",
            calls,
        )
        bare_bins: list[list[str]] = [["docker", "compose"]]
        pinned = Path("/tmp/hobby-qa-bin/docker-compose-v2.33.1")
        if pinned.is_file() and os.access(pinned, os.X_OK):
            bare_bins.append([str(pinned)])
        for cmd_prefix in bare_bins:
            with self.subTest(upgrade_bare_compose=" ".join(cmd_prefix)):
                bare = subprocess.run(
                    [*cmd_prefix, "config", "--format", "json"],
                    cwd=install_dir,
                    text=True,
                    capture_output=True,
                    env={"PATH": os.environ["PATH"]},
                )
                self.assertEqual(bare.returncode, 0, bare.stderr)
                bare_services = json.loads(bare.stdout)["services"]
                self.assertNotIn("build", bare_services["web"])
                self.assertEqual(bare_services["web"]["image"], "ghcr.io/mbledkowski/hoggium:new-app")
                self.assertNotIn("build", bare_services["plugins"])
                self.assertEqual(bare_services["plugins"]["image"], "ghcr.io/mbledkowski/hoggium-node:new-node")
                self.assertEqual((bare_services["web"].get("labels") or {}).get("com.example.user"), "yes")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\n"
            + "NODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node\n"
            + "POSTHOG_APP_TAG=local\n"
            + "POSTHOG_NODE_TAG=local\n",
        )
        self.assertEqual(env_map["POSTHOG_APP_TAG"], "latest")
        self.assertEqual(env_map["POSTHOG_NODE_TAG"], "latest")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\n"
            + "NODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node\n"
            + "POSTHOG_APP_TAG=1.0.0-build20261202\n"
            + "POSTHOG_NODE_TAG=1.0.0-build20261202\n",
        )
        self.assertEqual(env_map["POSTHOG_APP_TAG"], "1.0.0-build20261202")
        self.assertEqual(env_map["POSTHOG_NODE_TAG"], "1.0.0-build20261202")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL='GHCR.IO/PostHog/posthog'\n"
            + 'NODE_IMAGES_REGISTRY_URL="GHCR.IO/POSTHOG/POSTHOG-NODE"\n'
            + "COMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.custom.yml\n",
        )
        self.assertEqual(env_map["REGISTRY_URL"], "hoggium-local/app")
        self.assertEqual(env_map["NODE_IMAGES_REGISTRY_URL"], "hoggium-local/node")
        self.assertEqual(env_map["POSTHOG_APP_TAG"], "local")
        self.assertEqual(env_map["COMPOSE_FILE"], "docker-compose.yml:docker-compose.custom.yml")

        env_map, _, _ = run_upgrade_scenario(
            base_env + "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\n" + "POSTHOG_APP_TAG=local\n",
            extra_env={"POSTHOG_APP_TAG": "v4.0.0"},
        )
        self.assertEqual(env_map["POSTHOG_APP_TAG"], "v4.0.0")
        self.assertEqual(env_map["COMPOSE_FILE"], "docker-compose.yml:docker-compose.mirror-app.yml")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL=hoggium-local/app\n"
            + "POSTHOG_APP_TAG=local\n"
            + "COMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml\n",
        )
        self.assertNotIn("COMPOSE_FILE", env_map)

    def test_deploy_hobby_helpers_preserve_fork_mirror_and_compose_file(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        deploy_text = (repo_root / "bin" / "deploy-hobby").read_text()
        start = deploy_text.index("read_env_value() {")
        end = deploy_text.index("# Write .env only on a fresh install.")
        helpers = deploy_text[start:end]

        with tempfile.TemporaryDirectory() as tmp:
            install_dir = Path(tmp)
            (install_dir / "docker-compose.override.yml").write_text("services: {}\n")
            (install_dir / ".env").write_text(
                "REGISTRY_URL='ghcr.io/mbledkowski/hoggium'\n"
                'NODE_IMAGES_REGISTRY_URL="ghcr.io/mbledkowski/hoggium-node"\n'
            )
            script = (
                "set -euo pipefail\n"
                + helpers
                + "\n"
                + "migrate_legacy_registries\n"
                + "sync_compose_file_env 1 1\n"
                + 'printf "APP=%s\\nNODE=%s\\nCF=%s\\nARGS=%s\\n" '
                + '"$(read_env_value REGISTRY_URL)" '
                + '"$(read_env_value NODE_IMAGES_REGISTRY_URL)" '
                + '"$(read_env_value COMPOSE_FILE)" '
                + '"${COMPOSE_FILE_ARGS[*]}"\n'
            )
            res = subprocess.run(["bash", "-c", script], cwd=install_dir, text=True, capture_output=True, check=True)
            kv = dict(line.split("=", 1) for line in res.stdout.strip().splitlines())
            self.assertEqual(kv["APP"], "ghcr.io/mbledkowski/hoggium")
            self.assertEqual(kv["NODE"], "ghcr.io/mbledkowski/hoggium-node")
            self.assertEqual(
                kv["CF"],
                "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml:docker-compose.override.yml",
            )
            self.assertEqual(
                kv["ARGS"],
                "-f docker-compose.yml -f docker-compose.mirror-app.yml -f docker-compose.mirror-node.yml -f docker-compose.override.yml",
            )

            (install_dir / ".env").write_text(
                "REGISTRY_URL='DOCKER.IO/PostHog/posthog'\n"
                "NODE_IMAGES_REGISTRY_URL='GHCR.IO/PostHog/posthog-node'\n"
                "COMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml\n"
            )
            script_legacy = (
                "set -euo pipefail\n"
                + helpers
                + "\n"
                + "migrate_legacy_registries\n"
                + "sync_compose_file_env 0 0\n"
                + 'printf "APP=%s\\nNODE=%s\\nCF=%s\\n" '
                + '"$(read_env_value REGISTRY_URL)" '
                + '"$(read_env_value NODE_IMAGES_REGISTRY_URL)" '
                + '"$(read_env_value COMPOSE_FILE)"\n'
            )
            res2 = subprocess.run(
                ["bash", "-c", script_legacy], cwd=install_dir, text=True, capture_output=True, check=True
            )
            kv2 = dict(line.split("=", 1) for line in res2.stdout.strip().splitlines())
            self.assertEqual(kv2["APP"], "hoggium-local/app")
            self.assertEqual(kv2["NODE"], "hoggium-local/node")
            self.assertEqual(kv2["CF"], "")
