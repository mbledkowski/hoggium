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
            "HOGGIUM_SECRET": "example-secret",
            "ENCRYPTION_SALT_KEYS": "example-salt",
            "REGISTRY_URL": "example/hoggium",
            "HOGGIUM_APP_TAG": "example-tag",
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
            r"(?<!\$)\$\{(OBJECT_STORAGE_(?:(?:REPLAY|CYMBAL)_)?(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY))([^}]*)\}",
            compose.read_text(),
        )
        self.assertTrue(references)
        for name, modifier in references:
            self.assertTrue(modifier.startswith(":?"), f"${{{name}{modifier}}} must fail without the key")

        install_keys = {
            "OBJECT_STORAGE_ACCESS_KEY_ID": "install-access-key",
            "OBJECT_STORAGE_SECRET_ACCESS_KEY": "install-secret-key",
        }
        scoped_keys = {
            "OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID": "replay-access-key",
            "OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY": "replay-secret-key",
            "OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID": "cymbal-access-key",
            "OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY": "cymbal-secret-key",
        }
        # Ignore a local .env, so only the values below fill in the file.
        result = subprocess.run(
            ["docker", "compose", "-f", str(compose), "--env-file", os.devnull, "config", "--format", "json"],
            text=True,
            capture_output=True,
            env={"PATH": os.environ["PATH"], **install_keys, **scoped_keys},
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        services = json.loads(result.stdout)["services"]
        for service in ("web", "objectstorage"):
            environment = services[service]["environment"]
            self.assertEqual({key: environment.get(key) for key in install_keys}, install_keys)
        self.assertEqual(
            services["ingestion-sessionreplay"]["environment"]["SESSION_RECORDING_V2_S3_ACCESS_KEY_ID"],
            "replay-access-key",
        )
        self.assertEqual(services["cymbal"]["environment"]["OBJECT_STORAGE_ACCESS_KEY_ID"], "cymbal-access-key")
        # Django presigns URLs for its own bucket and Caddy routes only one, so they must match.
        # Readers of what Django writes (symbol sets, the flags cache) use the same bucket.
        # Recordings must stay outside it, or a leaked key could overwrite one through Caddy.
        public_bucket = services["proxy"]["environment"]["OBJECT_STORAGE_PUBLIC_BUCKET"]
        for service in (
            "web",
            "worker",
            "temporal-django-worker",
            "cymbal",
            "cymbal-resolution",
            "feature-flags",
            "hypercache-server",
        ):
            self.assertEqual(services[service]["environment"]["OBJECT_STORAGE_BUCKET"], public_bucket, service)
        for service in ("web", "worker", "ingestion-sessionreplay", "recording-api"):
            self.assertNotEqual(
                services[service]["environment"]["SESSION_RECORDING_V2_S3_BUCKET"], public_bucket, service
            )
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
            "OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID": "install-replay-access-key",
            "OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY": "install-replay-secret-key",
            "OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID": "install-cymbal-access-key",
            "OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY": "install-cymbal-secret-key",
            "REGISTRY_URL": "registry.example.com/hoggium",
            "HOGGIUM_APP_TAG": "v1.2.3",
            "NODE_IMAGES_REGISTRY_URL": "registry.example.com/hoggium-node",
            "HOGGIUM_NODE_TAG": "v1.2.3",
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
        for name in (
            "ingestion-analytics-processor",
            "ingestion-heatmaps-processor",
            "ingestion-clientwarnings-processor",
        ):
            self.assertIn(name, node_services)
        for name in (
            "ingestion-analytics-main-consumer",
            "ingestion-analytics-historical-consumer",
            "ingestion-analytics-overflow-consumer",
            "ingestion-heatmaps-consumer",
            "ingestion-clientwarnings-consumer",
        ):
            self.assertEqual(default_services[name]["image"], "hoggium-local/ingestion-consumer:local")
            self.assertIn(name, local_only_buildable)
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
                        "HOGGIUM_SECRET=secret",
                        "ENCRYPTION_SALT_KEYS=0123456789abcdef0123456789abcdef",
                        "OBJECT_STORAGE_ACCESS_KEY_ID=install-access-key",
                        "OBJECT_STORAGE_SECRET_ACCESS_KEY=install-secret-key",
                        "OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID=install-replay-access-key",
                        "OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY=install-replay-secret-key",
                        "OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID=install-cymbal-access-key",
                        "OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY=install-cymbal-secret-key",
                        "REGISTRY_URL=ghcr.io/mbledkowski/hoggium",
                        "HOGGIUM_APP_TAG=v1.2.3",
                        "NODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node",
                        "HOGGIUM_NODE_TAG=v1.2.3",
                        "COMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml:docker-compose.override.yml",
                    ]
                )
                + "\n"
            )
            # The installer clones the source checkout beside the Compose files it copies.
            (install_dir / "hoggium").symlink_to(repo_root, target_is_directory=True)
            checkout = repo_root.resolve()

            def assert_from_checkout(path: str, what: str, service: str) -> None:
                resolved = Path(path).resolve()
                self.assertTrue(
                    resolved.exists() and resolved.is_relative_to(checkout),
                    f"{service} {what} must come from ./hoggium, got {path}",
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
                    for name in (
                        "plugins",
                        "ingestion-ai",
                        "recording-api",
                        "ingestion-analytics-processor",
                        "ingestion-heatmaps-processor",
                        "ingestion-clientwarnings-processor",
                    ):
                        self.assertNotIn("build", services[name], f"{name} must not build on bare compose")
                        self.assertEqual(services[name].get("pull_policy"), "missing")
                        self.assertEqual(services[name].get("image"), "ghcr.io/mbledkowski/hoggium-node:v1.2.3")
                    self.assertEqual(
                        (services["web"].get("labels") or {}).get("com.example.custom_override"),
                        "preserved",
                    )
                    self.assertIn("build", services["capture"])

                    # Without the mirror overlays, every local build and checkout-owned mount reads
                    # from the checkout beside the Compose files, including the mounts that the base
                    # file defines from its own directory.
                    default = subprocess.run(
                        [*cmd_prefix, "-f", "docker-compose.yml", "config", "--format", "json"],
                        cwd=install_dir,
                        text=True,
                        capture_output=True,
                        env={"PATH": os.environ["PATH"]},
                    )
                    self.assertEqual(default.returncode, 0, default.stderr)
                    default_services = json.loads(default.stdout)["services"]
                    for name in ("web", "plugins", "capture", "livestream", "rust-node-toolchain"):
                        self.assertIn("build", default_services[name], f"{name} must build without the mirrors")
                    for name, service in default_services.items():
                        build = service.get("build") or {}
                        context = build.get("context")
                        if context:
                            assert_from_checkout(context, "build context", name)
                            assert_from_checkout(str(Path(context) / build["dockerfile"]), "Dockerfile", name)
                        for named in (build.get("additional_contexts") or {}).values():
                            if not named.startswith("service:"):
                                assert_from_checkout(named, "additional context", name)
                        for volume in service.get("volumes", []):
                            if volume["type"] != "bind":
                                continue
                            # Django reads the operator's GeoIP file from /code/share, the other services from /share.
                            install_dir_mounts = {"/compose": "compose", "/share": "share", "/code/share": "share"}
                            if volume["target"] in install_dir_mounts:
                                self.assertEqual(
                                    Path(volume["source"]).resolve(),
                                    (install_dir / install_dir_mounts[volume["target"]]).resolve(),
                                    f"{name} {volume['target']} must stay in the install directory",
                                )
                            else:
                                assert_from_checkout(volume["source"], volume["target"], name)

    def test_upgrade_hobby_shell_precedence_and_compose_file_persistence(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        upgrade_script = repo_root / "bin" / "upgrade-hobby"

        def run_upgrade_scenario(
            initial_env: str,
            extra_env: dict[str, str] | None = None,
            create_override: bool = False,
            expected_refusal: str | None = None,
            is_fresh: bool = False,
            ambient_project: str | None = None,
        ) -> tuple[dict[str, str], list[str], Path]:
            tmp = Path(tempfile.mkdtemp(prefix="upgrade-hobby-test-"))
            self.addCleanup(shutil.rmtree, tmp, True)
            install_dir = tmp / "install"
            checkout_dir = install_dir / "hoggium"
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
            shutil.copy(
                repo_root / "bin" / "helpers" / "check-hobby-service-migration.sh",
                checkout_dir / "bin" / "helpers" / "check-hobby-service-migration.sh",
            )
            if create_override:
                (install_dir / "docker-compose.override.yml").write_text(
                    "services:\n  web:\n    labels:\n      com.example.user: 'yes'\n"
                )
            if not is_fresh:
                (install_dir / "docker-compose.yml").write_text("services: {}\n")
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
                f"""
echo "docker $*" >> "{log_file}"
if [ "$1" = "ps" ]; then
    [ "${{MOCK_DOCKER_UNAVAILABLE:-}}" != "1" ] || exit 1
    case "$*" in
        *com.docker.compose.service=kafka*) printf '%s\\n' "${{MOCK_KAFKA_IMAGE:-}}" ;;
        *com.docker.compose.service=elasticsearch*) printf '%s\\n' "${{MOCK_ELASTICSEARCH:-}}" ;;
        *com.docker.compose.project=*) printf '%s\\n' "${{MOCK_ANY_CONTAINER:-}}" ;;
    esac
    exit 0
fi
if [ "$1" = "volume" ] && [ "$2" = "ls" ]; then
    if [ "$3" = "--format" ]; then
        [ "${{MOCK_REDPANDA_VOLUME:-}}" != "1" ] || printf '%s\\n' "${{MOCK_REDPANDA_VOLUME_NAME:-hoggium-hobby_redpanda-data}}"
        [ "${{MOCK_ANY_VOLUME:-}}" != "1" ] || printf '%s\\n' "${{MOCK_VOLUME_PREFIX:-hoggium-hobby}}_postgres-data"
        exit 0
    fi
    if [ "$3" = "-q" ]; then
        printf 'clickhouse-data\\npostgres-data\\n'
    else
        printf 'DRIVER VOLUME NAME\\nlocal clickhouse-data\\nlocal postgres-data\\n'
    fi
    exit 0
fi
if [ "$1" = "volume" ] && [ "$2" = "inspect" ]; then
    printf '%s\\n' "${{MOCK_REDPANDA_VOLUME_LABEL:-}}"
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
if [ "$1" = "show" ]; then
    case "$2" in
        *:bin/helpers/check-hobby-service-migration.sh)
            cat bin/helpers/check-hobby-service-migration.sh
            exit $?
            ;;
    esac
    cat docker-compose.base.yml docker-compose.hobby.yml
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

            run_env = {
                "PATH": f"{mock_bin}:{os.environ['PATH']}",
                "HOME": str(tmp),
            }
            if ambient_project is not None:
                run_env["COMPOSE_PROJECT_NAME"] = ambient_project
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
            if expected_refusal is not None:
                self.assertEqual(res.returncode, 1, res.stdout + res.stderr)
                self.assertIn(expected_refusal, res.stdout + res.stderr)
                # Non-mutation: a refusal must leave .env and the installed Compose file untouched.
                self.assertEqual((install_dir / ".env").read_text(), initial_env)
                if is_fresh:
                    self.assertFalse((install_dir / "docker-compose.yml").exists())
                else:
                    self.assertEqual((install_dir / "docker-compose.yml").read_text(), "services: {}\n")
                calls = log_file.read_text().splitlines() if log_file.exists() else []
                self.assertFalse(any(" stop" in call for call in calls))
                self.assertFalse(any(" pull" in call or " build" in call for call in calls))
                return {}, calls, install_dir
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
            "COMPOSE_PROJECT_NAME=hoggium-hobby\n"
            "HOGGIUM_SECRET=secret\n"
            "ENCRYPTION_SALT_KEYS=0123456789abcdef0123456789abcdef\n"
            "CDP_SEALED_STATE_KEYS=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\n"
            "INTERNAL_REQUEST_TOKEN=i\n"
            "RECORDING_API_JWT_SECRET=r\n"
            "BROWSERLESS_CDP_URL=https://renderer.example.com\n"
            "BROWSERLESS_TOKEN=renderer-token\n"
            "HEATMAP_BROWSERLESS_URL=wss://renderer.example.com/heatmap\n"
            "HEATMAP_BROWSERLESS_TOKEN=heatmap-token\n"
            "HEATMAP_BROWSERLESS_SCREENSHOT_COOKIES_ENABLED=false\n"
            "OBJECT_STORAGE_ACCESS_KEY_ID=key123\n"
            "OBJECT_STORAGE_SECRET_ACCESS_KEY=sec123\n"
            "OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID=replay123\n"
            "OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY=replaysec123\n"
            "OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID=cymbal123\n"
            "OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY=cymbalsec123\n"
            'CADDY_HOST="example.com, http://, https://"\n'
            "CADDY_TLS_BLOCK=\n"
            "BATCH_EXPORTS_ENABLED=false\n"
        )

        for state, refusal in (
            ({"MOCK_KAFKA_IMAGE": "docker.io/redpandadata/redpanda:v25.1.9"}, "This install ran Redpanda"),
            ({"MOCK_REDPANDA_VOLUME": "1"}, "This install ran Redpanda"),
            ({"MOCK_ELASTICSEARCH": "container-id (Exited)"}, "This install still has an Elasticsearch container"),
            ({"MOCK_DOCKER_UNAVAILABLE": "1"}, "Could not ask Docker"),
        ):
            with self.subTest(state=state):
                run_upgrade_scenario(base_env, extra_env=state, expected_refusal=refusal)
        run_upgrade_scenario(
            base_env.replace("COMPOSE_PROJECT_NAME=hoggium-hobby\n", ""),
            expected_refusal="Cannot determine the existing Compose project",
            ambient_project="ambient-other",
        )

        # A custom installed project is inspected (never the ambient one) and refused without
        # mutating .env: the Redpanda volume is looked up under the installed project name.
        custom_env = base_env.replace("COMPOSE_PROJECT_NAME=hoggium-hobby", "COMPOSE_PROJECT_NAME=custom-hobby")
        _, custom_calls, _ = run_upgrade_scenario(
            custom_env,
            extra_env={"MOCK_REDPANDA_VOLUME": "1", "MOCK_REDPANDA_VOLUME_NAME": "custom-hobby_redpanda-data"},
            expected_refusal="This install ran Redpanda",
            ambient_project="ambient-other",
        )
        self.assertTrue(
            any("label=com.docker.compose.project=custom-hobby" in call for call in custom_calls),
            f"helper must inspect the installed project, got: {custom_calls}",
        )
        self.assertFalse(any("label=com.docker.compose.project=ambient-other" in call for call in custom_calls))

        run_upgrade_scenario(
            base_env,
            extra_env={"MOCK_ANY_CONTAINER": "existing-image"},
            expected_refusal="already exists on this Docker host",
            is_fresh=True,
            ambient_project="ambient-other",
        )

        # A custom installed project is preserved through a successful upgrade (not rewritten
        # to the fresh-install default), and the ambient project is ignored.
        env_map, _, _ = run_upgrade_scenario(
            custom_env,
            extra_env={
                "MOCK_REDPANDA_VOLUME": "1",
                "MOCK_REDPANDA_VOLUME_NAME": "custom-hobby_redpanda-data",
                "MOCK_REDPANDA_VOLUME_LABEL": "true",
            },
            ambient_project="ambient-other",
        )
        self.assertEqual(env_map["COMPOSE_PROJECT_NAME"], "custom-hobby")

        env_map, calls, install_dir = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL='ghcr.io/mbledkowski/hoggium'\n"
            + 'NODE_IMAGES_REGISTRY_URL="ghcr.io/mbledkowski/hoggium-node"\n'
            + "HOGGIUM_APP_TAG=old-app\n"
            + "HOGGIUM_NODE_TAG=old-node\n",
            extra_env={
                "HOGGIUM_APP_TAG": "new-app",
                "HOGGIUM_NODE_TAG": "new-node",
                "MOCK_KAFKA_IMAGE": "apache/kafka:4.1.2",
                "MOCK_REDPANDA_VOLUME": "1",
                "MOCK_REDPANDA_VOLUME_LABEL": "true",
            },
            create_override=True,
        )
        self.assertEqual(env_map["REGISTRY_URL"], "ghcr.io/mbledkowski/hoggium")
        self.assertEqual(env_map["NODE_IMAGES_REGISTRY_URL"], "ghcr.io/mbledkowski/hoggium-node")
        self.assertEqual(env_map["HOGGIUM_APP_TAG"], "new-app")
        self.assertEqual(env_map["HOGGIUM_NODE_TAG"], "new-node")
        self.assertEqual(env_map["COMPOSE_PROJECT_NAME"], "hoggium-hobby")
        self.assertRegex(env_map["PAGE_RENDERER_TOKEN"], r"^[a-f0-9]{64}$")
        for key, value in {
            "BROWSERLESS_CDP_URL": "https://renderer.example.com",
            "BROWSERLESS_TOKEN": "renderer-token",
            "HEATMAP_BROWSERLESS_URL": "wss://renderer.example.com/heatmap",
            "HEATMAP_BROWSERLESS_TOKEN": "heatmap-token",
            "HEATMAP_BROWSERLESS_SCREENSHOT_COOKIES_ENABLED": "false",
        }.items():
            self.assertEqual(env_map[key], value)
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
            + "HOGGIUM_APP_TAG=local\n"
            + "HOGGIUM_NODE_TAG=local\n",
        )
        self.assertEqual(env_map["HOGGIUM_APP_TAG"], "latest")
        self.assertEqual(env_map["HOGGIUM_NODE_TAG"], "latest")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\n"
            + "NODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node\n"
            + "HOGGIUM_APP_TAG=1.0.0-build20261202\n"
            + "HOGGIUM_NODE_TAG=1.0.0-build20261202\n",
        )
        self.assertEqual(env_map["HOGGIUM_APP_TAG"], "1.0.0-build20261202")
        self.assertEqual(env_map["HOGGIUM_NODE_TAG"], "1.0.0-build20261202")

        env_map, _, _ = run_upgrade_scenario(
            base_env + "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\n" + "HOGGIUM_APP_TAG=local\n",
            extra_env={"HOGGIUM_APP_TAG": "v4.0.0"},
        )
        self.assertEqual(env_map["HOGGIUM_APP_TAG"], "v4.0.0")
        self.assertEqual(env_map["COMPOSE_FILE"], "docker-compose.yml:docker-compose.mirror-app.yml")

        env_map, _, _ = run_upgrade_scenario(
            base_env
            + "REGISTRY_URL=hoggium-local/app\n"
            + "HOGGIUM_APP_TAG=local\n"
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

    def test_standalone_compose_files_include_legacy_guard(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        env = {
            "PATH": os.environ["PATH"],
            "OBJECT_STORAGE_ACCESS_KEY_ID": "key",
            "OBJECT_STORAGE_SECRET_ACCESS_KEY": "secret",
            "OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID": "replay-key",
            "OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY": "replay-secret",
            "OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID": "cymbal-key",
            "OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY": "cymbal-secret",
            "SANDBOX_CLAUDE_AUTH": os.devnull,
        }
        with tempfile.TemporaryDirectory() as tmp:
            install_dir = Path(tmp)
            shutil.copy(repo_root / "docker-compose.base.yml", install_dir / "docker-compose.base.yml")
            shutil.copy(repo_root / "docker-compose.hobby.yml", install_dir / "docker-compose.yml")
            shutil.copy(repo_root / ".env.services", install_dir / ".env.services")
            files = [install_dir / "docker-compose.yml"] + [
                repo_root / f"docker-compose.{name}.yml"
                for name in ("hobby", "dev", "dev-full", "sandbox", "multinode-clickhouse")
            ]
            for compose in files:
                with self.subTest(compose=str(compose)):
                    result = subprocess.run(
                        [
                            "docker",
                            "compose",
                            "-f",
                            str(compose),
                            "--env-file",
                            os.devnull,
                            "config",
                            "--format",
                            "json",
                        ],
                        text=True,
                        capture_output=True,
                        env=env,
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    config = json.loads(result.stdout)
                    self.assertEqual(config["volumes"]["redpanda-data"]["labels"]["io.hoggium.kafka-guard"], "true")
                    self.assertEqual(
                        config["services"]["kafka"]["depends_on"]["kafka-legacy-check"]["condition"],
                        "service_completed_successfully",
                    )
                    self.assertIn("kafka-legacy-check", config["services"])

    def test_kafka_legacy_check_guards_fresh_and_redpanda_data(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        docker_compose = shutil.which("docker")
        if docker_compose is None:
            self.skipTest("docker is not available")
        rendered = subprocess.run(
            [
                docker_compose,
                "compose",
                "-f",
                "docker-compose.base.yml",
                "config",
                "--no-consistency",
                "--format",
                "json",
            ],
            cwd=repo_root,
            text=True,
            capture_output=True,
            env={"PATH": os.environ["PATH"], "HOME": os.environ.get("HOME", "/tmp")},
        )
        self.assertEqual(rendered.returncode, 0, rendered.stderr)
        config = json.loads(rendered.stdout)
        services = config["services"]
        self.assertIn("kafka-legacy-check", services)
        check = services["kafka-legacy-check"]
        check_volumes = {volume["source"]: volume for volume in check["volumes"]}
        # Both broker data volumes are inspected read-only, never written or discarded.
        self.assertEqual(set(check_volumes), {"kafka-data", "redpanda-data"})
        self.assertTrue(all(volume.get("read_only") for volume in check_volumes.values()))
        self.assertIn("redpanda-data", config["volumes"])
        # Kafka cannot start (and so cannot format a fresh volume) until the check passes.
        self.assertEqual(
            services["kafka"]["depends_on"]["kafka-legacy-check"]["condition"],
            "service_completed_successfully",
        )
        shell, flags, script = check["command"]
        script = script.replace("$$", "$")
        self.assertIn("e", flags)
        with tempfile.TemporaryDirectory() as tmp:
            legacy = Path(tmp) / "legacy"
            kafka_data = Path(tmp) / "kafka-data"
            legacy.mkdir()
            kafka_data.mkdir()
            local_script = script.replace("/redpanda-data", str(legacy)).replace("/kafka-data", str(kafka_data))
            syntax = subprocess.run(["sh", "-n"], input=local_script, text=True, capture_output=True)
            self.assertEqual(syntax.returncode, 0, syntax.stderr)
            fresh = subprocess.run([shell, flags, local_script], text=True, capture_output=True)
            self.assertEqual(fresh.returncode, 0, fresh.stderr)
            (legacy / "redpanda").mkdir()
            refused = subprocess.run([shell, flags, local_script], text=True, capture_output=True)
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("Refusing to start Kafka", refused.stdout + refused.stderr)
            (legacy / "redpanda").rmdir()
            (kafka_data / "redpanda").mkdir()
            refused = subprocess.run([shell, flags, local_script], text=True, capture_output=True)
            self.assertNotEqual(refused.returncode, 0)
            self.assertIn("kafka-data volume contains Redpanda data", refused.stdout)
            (kafka_data / "redpanda").rmdir()
            legacy.rmdir()
            unreadable = subprocess.run([shell, flags, local_script], text=True, capture_output=True)
            self.assertNotEqual(unreadable.returncode, 0)

    def test_installers_refuse_a_legacy_installation_before_acting(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        for script_name in ("deploy-hobby", "upgrade-hobby"):
            with self.subTest(script=script_name), tempfile.TemporaryDirectory() as tmp:
                install_dir = Path(tmp)
                (install_dir / "posthog").mkdir()
                (install_dir / ".env").write_text("POSTHOG_SECRET=old\n")
                marker = install_dir / "sudo-called"
                mock_bin = install_dir / "bin"
                mock_bin.mkdir()
                sudo = mock_bin / "sudo"
                sudo.write_text(f"#!/usr/bin/env bash\ntouch {marker}\nexit 0\n")
                sudo.chmod(0o755)

                result = subprocess.run(
                    ["bash", str(repo_root / "bin" / script_name)],
                    cwd=install_dir,
                    text=True,
                    capture_output=True,
                    env={"PATH": f"{mock_bin}:{os.environ['PATH']}"},
                )

                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Existing installations are not upgraded in place", result.stderr)
                self.assertFalse(marker.exists(), "the installer must not run sudo before refusing")
