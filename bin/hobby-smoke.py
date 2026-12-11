#!/usr/bin/env python3
"""Smoke-test a running local Hoggium Hobby install.

Talks only to the instance given with --base-url and to that install's local
Docker Compose project. Requires no cloud account, no SSH access, and no
external credentials: the smoke user and personal API key are minted inside the
install's web container via bin/hobby-ci-setup-user.py and are never logged.

Run from the Hobby install directory (which holds .env and docker-compose.yml):

    python3 /path/to/checkout/bin/hobby-smoke.py --base-url http://127.0.0.1

Or point explicitly at another install directory or HTTPS origin:

    python3 bin/hobby-smoke.py --base-url https://hoggium.example.test \\
        --install-root /srv/hoggium --insecure

Checks run in order; each must pass before the next starts:

1. /_preflight reports django, redis, plugins, celery, clickhouse, kafka, db,
   and object_storage healthy.
2. All required Hobby services have a running container in the Compose project.
3. Kafka has the personhog_updates changelog topic (1 partition,
   cleanup.policy=compact,delete), Hobby retention limits (86400000 ms,
   1073741824 bytes), and core pre-created topics.
4. If share/GeoLite2-City.mmdb is present in the install root, GeoIP services
   can open it; if absent, GeoIP stays disabled without error.
5. A 100%-rollout feature flag resolves enabled at /flags/?v=2 and passes test
   evaluation, then is deleted.
6. A unique `hoggium_smoke_test` event and `$exception` event sent to /capture/
   are queryable via /api/projects/@current/events/ by capture_id (and carry no
   $geoip_* properties when no GeoIP database is installed).
7. The captured `$exception` event produces an error tracking issue.
8. A session recording sent to /s/ appears in /api/projects/@current/session_recordings.
9. An OTLP log sent to /i/v1/logs and a span sent to /i/v1/traces are queryable.
10. A small object written to the configured local S3 bucket reads back cleanly,
    generates a valid bucket/key presigned path, and deletes cleanly.
11. With --max-memory-mib, total project container memory stays within budget.

Run only against a disposable install: the smoke user, personal API key, and
ingested records remain in the database.
"""

# ruff: noqa: T201 allow print statements

import re
import ssl
import sys
import json
import time
import uuid
import argparse
import datetime
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_PROJECT = "hoggium-hobby"

REQUIRED_SERVICES = (
    "proxy",
    "web",
    "worker",
    "db",
    "redis7",
    "clickhouse",
    "kafka",
    "capture",
    "plugins",
    "ingestion-general",
    "ingestion-error-tracking",
    "cymbal",
)

PREFLIGHT_KEYS = (
    "django",
    "redis",
    "plugins",
    "celery",
    "clickhouse",
    "kafka",
    "db",
    "object_storage",
)

# Must match docker/kafka/init-topics.sh and docker-compose.hobby.yml.
KAFKA_BOOTSTRAP = "kafka:9092"
KAFKA_TOPICS_BIN = "/opt/kafka/bin/kafka-topics.sh"
KAFKA_CONFIGS_BIN = "/opt/kafka/bin/kafka-configs.sh"
KAFKA_REQUIRED_TOPICS = ("clickhouse_events_json", "personhog_updates", "personhog_changelog_relay_dlq")
PERSONHOG_UPDATES_PARTITIONS = 1
KAFKA_BROKER_ID = "1"
KAFKA_BROKER_EXPECTED_CONFIGS = {
    "log.retention.ms": "86400000",
    "log.retention.bytes": "1073741824",
}
PERSONHOG_UPDATES_EXPECTED_CONFIGS = {
    "cleanup.policy": "compact,delete",
}

GEOIP_SERVICES = ("plugins", "ingestion-general", "ingestion-error-tracking")
GEOIP_DATABASE = Path("share") / "GeoLite2-City.mmdb"
# Verify the installed MMDB opens cleanly (works for both full databases and test fixtures).
MMDB_CHECK_SCRIPT = (
    "const {Reader} = require(require.resolve('@maxmind/geoip2-node', {paths: ['/code/nodejs']}));"
    "const path = process.env.MMDB_FILE_LOCATION || '../share/GeoLite2-City.mmdb';"
    "Reader.open(path).then(() => {"
    "console.log(`${path} loaded`);"
    "}).catch((error) => { console.error(error.message); process.exit(1) })"
)

DEFAULT_MEMORY_BUDGET_MIB = 10000
MEMORY_FLOOR_MIB = 2000
DOCKER_MEMORY_UNITS_IN_MIB = {"B": 1 / 1024**2, "KiB": 1 / 1024, "MiB": 1, "GiB": 1024}

SMOKE_EVENT = "hoggium_smoke_test"
SMOKE_SOURCE = "hobby-smoke"


class SmokeFailure(Exception):
    """A smoke check failed; its message is guaranteed not to contain minted tokens."""


def parse_docker_stats_memory(output: str) -> dict[str, float]:
    """Map container name to MiB from `docker compose stats` lines such as `hoggium-hobby-web-1 1.8GiB / 15.6GiB`."""
    usage: dict[str, float] = {}
    for line in output.strip().splitlines():
        parts = line.split()
        if len(parts) < 2:
            raise SmokeFailure(f"Unrecognised docker stats line: {line!r}")
        name, used = parts[0], parts[1]
        match = re.fullmatch(r"([\d.]+)(B|KiB|MiB|GiB)", used)
        if not match:
            raise SmokeFailure(f"Unrecognised docker stats memory value: {line!r}")
        usage[name] = float(match.group(1)) * DOCKER_MEMORY_UNITS_IN_MIB[match.group(2)]
    return usage


def parse_kafka_topic_partitions(describe_output: str, topic: str) -> int | None:
    """Extract PartitionCount from `kafka-topics.sh --describe --topic <topic>` output."""
    match = re.search(rf"^Topic:\s*{re.escape(topic)}\b.*?PartitionCount:\s*(\d+)", describe_output, re.MULTILINE)
    return int(match.group(1)) if match else None


def parse_kafka_effective_configs(configs_output: str) -> dict[str, str]:
    """Parse `<key>=<value> sensitive=...` lines from `kafka-configs.sh --describe --all`."""
    return dict(re.findall(r"^\s*([\w.]+)=([^\s]+)\s+sensitive=", configs_output, re.MULTILINE))


def _parse_json(body: str) -> Any:
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        return None


def _unverified_ssl_context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


def _detect_compose_command() -> list[str]:
    for candidate in (["docker", "compose"], ["docker-compose"]):
        try:
            result = subprocess.run(
                [*candidate, "version"],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
            )
            if result.returncode == 0:
                return candidate
        except FileNotFoundError:
            continue
    raise SmokeFailure("Neither 'docker compose' nor 'docker-compose' is available on this machine")


class HobbySmoke:
    def __init__(
        self,
        base_url: str,
        install_root: Path,
        project: str,
        timeout: int,
        poll_interval: int,
        *,
        insecure: bool = False,
        host_header: str | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.install_root = install_root
        self.project = project
        self.timeout = timeout
        self.poll_interval = poll_interval
        self.host_header = host_header
        self.ssl_context = _unverified_ssl_context() if insecure else None
        self.compose_cmd: list[str] | None = None
        self.personal_api_key: str | None = None
        self.project_api_token: str | None = None
        self.geoip_installed = False
        self.exception_value: str | None = None
        self.error_date_from: str | None = None
        self.completed: list[str] = []

    def _redact(self, text: str) -> str:
        for secret in (self.project_api_token, self.personal_api_key):
            if secret:
                text = text.replace(secret, "<redacted>")
        return text

    def _fail(self, message: str) -> SmokeFailure:
        return SmokeFailure(self._redact(message))

    # Local Docker Compose helpers

    def _compose_prefix(self) -> list[str]:
        if self.compose_cmd is None:
            self.compose_cmd = _detect_compose_command()
        return [*self.compose_cmd, "--project-directory", str(self.install_root), "-p", self.project]

    def compose(self, *args: str, stdin: str | None = None, timeout: int = 120) -> str:
        command = [*self._compose_prefix(), *args]
        try:
            result = subprocess.run(
                command,
                cwd=self.install_root,
                input=stdin,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
        except FileNotFoundError as e:
            raise self._fail("Docker Compose is not available on this machine") from e
        except subprocess.TimeoutExpired as e:
            raise self._fail(f"docker compose {' '.join(args[:2])} timed out after {timeout}s") from e
        if result.returncode != 0:
            detail = self._redact(result.stderr.strip()[:2000])
            raise self._fail(f"docker compose {' '.join(args[:2])} failed (exit {result.returncode}): {detail}")
        return result.stdout

    def compose_exec(self, service: str, *command: str, stdin: str | None = None, timeout: int = 120) -> str:
        return self.compose("exec", "-T", service, *command, stdin=stdin, timeout=timeout)

    # HTTP helpers

    def request(
        self,
        method: str,
        path: str,
        *,
        body: Any = None,
        params: dict[str, str] | None = None,
        authenticated: bool = False,
        timeout: int = 30,
    ) -> tuple[int | None, str]:
        """Return (status, response_text); status is None when a network/TLS error occurs."""
        url = f"{self.base_url}{path}"
        if params:
            url += f"?{urllib.parse.urlencode(params)}"
        headers: dict[str, str] = {}
        payload: bytes | None = None
        if self.host_header:
            headers["Host"] = self.host_header
        if body is not None:
            payload = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if authenticated:
            if not self.personal_api_key:
                raise self._fail("No personal API key has been minted yet")
            headers["Authorization"] = f"Bearer {self.personal_api_key}"

        req = urllib.request.Request(url, data=payload, headers=headers, method=method)  # noqa: S310
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=self.ssl_context) as response:  # noqa: S310
                return response.status, response.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as e:
            return e.code, self._redact(e.read().decode("utf-8", errors="replace"))
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            reason = getattr(e, "reason", e)
            return None, self._redact(f"{type(reason).__name__}: {reason}")

    def poll(self, label: str, attempt_check) -> Any:
        """Call attempt_check() until it returns a tuple (result,), or fail after self.timeout seconds."""
        deadline = time.monotonic() + self.timeout
        attempt = 0
        last_state = "no result yet"
        while True:
            attempt += 1
            outcome = attempt_check()
            if isinstance(outcome, tuple):
                return outcome
            last_state = self._redact(str(outcome))
            if time.monotonic() >= deadline:
                raise self._fail(
                    f"{label} not confirmed within {self.timeout}s ({attempt} polls), last state: {last_state}"
                )
            print(f"   Poll {attempt}: {label}: {last_state}", flush=True)
            time.sleep(self.poll_interval)

    def capture(self, path: str, body: Any, *, params: dict[str, str] | None = None) -> None:
        status, response = self.request("POST", path, body=body, params=params, timeout=30)
        if status != 200:
            raise self._fail(f"Capture to {path} failed: HTTP {status} - {response[:200]}")

    # Checks

    def check_preflight(self) -> None:
        print("Checking /_preflight reports healthy...", flush=True)

        def attempt():
            status, body = self.request("GET", "/_preflight", timeout=10)
            if status != 200:
                return f"HTTP {status} ({body[:120]})"
            data = _parse_json(body)
            if not isinstance(data, dict):
                return "non-JSON response"
            failing = [key for key in PREFLIGHT_KEYS if not data.get(key)]
            return f"failing keys: {', '.join(failing)}" if failing else (True,)

        self.poll("preflight", attempt)
        print("Preflight reports all services healthy", flush=True)
        self.completed.append("preflight healthy")

    def check_required_services(self) -> None:
        print("Checking required Compose services are running...", flush=True)

        def attempt():
            output = self.compose("ps", "--status", "running", "--services", timeout=30)
            running = {line.strip() for line in output.splitlines() if line.strip()}
            missing = [service for service in REQUIRED_SERVICES if service not in running]
            return f"not running: {', '.join(missing)}" if missing else (True,)

        self.poll("required services", attempt)
        print(f"All {len(REQUIRED_SERVICES)} required services are running", flush=True)
        self.completed.append("required services running")

    def check_kafka(self) -> None:
        print("Checking Kafka topics, partitions, and retention...", flush=True)
        problems: list[str] = []

        topic_list_output = self.compose_exec(
            "kafka",
            KAFKA_TOPICS_BIN,
            "--bootstrap-server",
            KAFKA_BOOTSTRAP,
            "--list",
            timeout=60,
        )
        existing_topics = {line.strip() for line in topic_list_output.splitlines() if line.strip()}
        missing_topics = [topic for topic in KAFKA_REQUIRED_TOPICS if topic not in existing_topics]
        if missing_topics:
            problems.append(f"missing topics: {', '.join(missing_topics)}")

        broker_configs_output = self.compose_exec(
            "kafka",
            KAFKA_CONFIGS_BIN,
            "--bootstrap-server",
            KAFKA_BOOTSTRAP,
            "--describe",
            "--entity-type",
            "brokers",
            "--entity-name",
            KAFKA_BROKER_ID,
            "--all",
            timeout=60,
        )
        broker_configs = parse_kafka_effective_configs(broker_configs_output)
        for key, expected in KAFKA_BROKER_EXPECTED_CONFIGS.items():
            actual = broker_configs.get(key)
            if actual != expected:
                problems.append(f"broker {KAFKA_BROKER_ID} {key} is {actual!r}, expected {expected!r}")

        if "personhog_updates" in existing_topics:
            describe_output = self.compose_exec(
                "kafka",
                KAFKA_TOPICS_BIN,
                "--bootstrap-server",
                KAFKA_BOOTSTRAP,
                "--describe",
                "--topic",
                "personhog_updates",
                timeout=60,
            )
            partitions = parse_kafka_topic_partitions(describe_output, "personhog_updates")
            if partitions != PERSONHOG_UPDATES_PARTITIONS:
                problems.append(
                    f"personhog_updates has {partitions!r} partitions, expected {PERSONHOG_UPDATES_PARTITIONS}"
                )

            configs_output = self.compose_exec(
                "kafka",
                KAFKA_CONFIGS_BIN,
                "--bootstrap-server",
                KAFKA_BOOTSTRAP,
                "--describe",
                "--entity-type",
                "topics",
                "--entity-name",
                "personhog_updates",
                "--all",
                timeout=60,
            )
            effective = parse_kafka_effective_configs(configs_output)
            for key, expected in PERSONHOG_UPDATES_EXPECTED_CONFIGS.items():
                actual = effective.get(key)
                if actual != expected:
                    problems.append(f"personhog_updates {key} is {actual!r}, expected {expected!r}")

        if problems:
            raise self._fail("Kafka configuration mismatch: " + "; ".join(problems))
        print("Kafka topics, partitions, and retention match Hobby defaults", flush=True)
        self.completed.append("kafka topics and retention")

    def check_geoip(self) -> None:
        if not (self.install_root / GEOIP_DATABASE).is_file():
            print(f"No {GEOIP_DATABASE} found: GeoIP stays disabled", flush=True)
            self.geoip_installed = False
            return

        print(f"Checking GeoIP services can open {GEOIP_DATABASE}...", flush=True)
        failures: list[str] = []
        for service in GEOIP_SERVICES:
            try:
                output = self.compose_exec(service, "node", "-e", MMDB_CHECK_SCRIPT, timeout=60)
            except SmokeFailure as e:
                failures.append(f"{service}: {e}")
            else:
                print(f"   {service}: {output.strip()}", flush=True)
        if failures:
            raise self._fail("GeoIP database could not be opened: " + "; ".join(failures))
        self.geoip_installed = True
        self.completed.append("GeoIP database loads")

    def mint_keys(self) -> None:
        print("Seeding smoke user and minting API credentials inside web container...", flush=True)
        setup_script = Path(__file__).with_name("hobby-ci-setup-user.py").read_text(encoding="utf-8")
        output = self.compose_exec(
            "web",
            "env",
            "PYTHONPATH=/code:/python-runtime",
            "python",
            "-",
            stdin=setup_script,
            timeout=120,
        )
        # Never print or include stdout in errors: it carries the minted project token and personal key.
        values = next((line.strip().split("|||") for line in reversed(output.splitlines()) if "|||" in line), None)
        if values is None or len(values) != 2 or not all(values):
            raise SmokeFailure("Smoke user setup completed without printing project token and personal API key")
        self.project_api_token, self.personal_api_key = values[0].strip(), values[1].strip()
        if not self.project_api_token or not self.personal_api_key:
            raise SmokeFailure("Smoke user setup returned an empty project token or personal API key")
        print("Seeded smoke user and minted credentials (redacted)", flush=True)

    def check_feature_flag(self) -> None:
        flag_key = f"hoggium-smoke-test-{time.time_ns()}"
        distinct_id = f"hoggium-smoke-flags-{uuid.uuid4()}"
        print(f"Creating feature flag '{flag_key}' (100% rollout)...", flush=True)
        status, body = self.request(
            "POST",
            "/api/projects/@current/feature_flags/",
            body={"key": flag_key, "filters": {"groups": [{"properties": [], "rollout_percentage": 100}]}},
            authenticated=True,
        )
        parsed = _parse_json(body) if status == 201 else None
        flag_id = parsed.get("id") if isinstance(parsed, dict) else None
        if flag_id is None:
            raise self._fail(f"Feature flag create failed: HTTP {status} - {body[:200]}")

        try:
            print("Polling /flags/?v=2 for the new flag...", flush=True)

            def attempt():
                f_status, f_body = self.request(
                    "POST",
                    "/flags/",
                    params={"v": "2"},
                    body={"token": self.project_api_token, "distinct_id": distinct_id},
                    timeout=10,
                )
                data = _parse_json(f_body) if f_status == 200 else None
                if isinstance(data, dict) and data.get("flags", {}).get(flag_key, {}).get("enabled"):
                    return (True,)
                return f"HTTP {f_status}, flag not enabled yet"

            self.poll("/flags/?v=2", attempt)
            print("/flags/?v=2 returned the flag as enabled", flush=True)

            eval_status, eval_body = self.request(
                "POST",
                f"/api/projects/@current/feature_flags/{flag_id}/test_evaluation/",
                body={"distinct_id": distinct_id},
                authenticated=True,
            )
            eval_data = _parse_json(eval_body) if eval_status == 200 else None
            if not isinstance(eval_data, dict) or eval_data.get("result") is not True:
                raise self._fail(f"Feature flag test evaluation failed: HTTP {eval_status} - {eval_body[:200]}")
            print("Feature flag test evaluation returned true", flush=True)
        finally:
            self.request("DELETE", f"/api/projects/@current/feature_flags/{flag_id}/", authenticated=True)
        self.completed.append("feature flag evaluated")

    def check_events(self) -> None:
        capture_id = str(uuid.uuid4())
        self.exception_value = f"hoggium_smoke_error_{time.time_ns()}"
        self.error_date_from = datetime.datetime.now(datetime.UTC).isoformat()
        events = [
            {"event": SMOKE_EVENT, "properties": {"source": SMOKE_SOURCE, "capture_id": capture_id}},
            {
                "event": "$exception",
                "properties": {
                    "source": SMOKE_SOURCE,
                    "capture_id": capture_id,
                    "$exception_list": [
                        {
                            "type": "HoggiumSmokeTestError",
                            "value": self.exception_value,
                            "mechanism": {"handled": True, "synthetic": True},
                            "stacktrace": {"type": "raw", "frames": []},
                        }
                    ],
                },
            },
        ]
        for event in events:
            print(f"Sending event '{event['event']}' to /capture/...", flush=True)
            self.capture(
                "/capture/",
                {"api_key": self.project_api_token, "distinct_id": "hoggium-smoke-user", **event},
            )

        print(f"Polling /api/projects/@current/events/ (timeout {self.timeout}s)...", flush=True)
        pending = {event["event"] for event in events}
        deadline = time.monotonic() + self.timeout
        attempt = 0
        while pending:
            attempt += 1
            for event_name in sorted(pending):
                status, body = self.request(
                    "GET",
                    "/api/projects/@current/events/",
                    params={"event": event_name},
                    authenticated=True,
                    timeout=15,
                )
                data = _parse_json(body) if status == 200 else None
                if not isinstance(data, dict):
                    print(f"   Poll {attempt}: '{event_name}' returned HTTP {status}", flush=True)
                    continue
                found = [
                    result
                    for result in data.get("results", [])
                    if result.get("properties", {}).get("capture_id") == capture_id
                ]
                if not found:
                    print(f"   Poll {attempt}: '{event_name}' not found yet", flush=True)
                    continue
                if event_name == SMOKE_EVENT and not self.geoip_installed:
                    geoip_keys = sorted(key for key in found[0].get("properties", {}) if key.startswith("$geoip_"))
                    if geoip_keys:
                        raise self._fail(
                            f"Event '{SMOKE_EVENT}' has unexpected GeoIP properties {geoip_keys} with no MMDB installed"
                        )
                print(f"Event '{event_name}' found after {attempt} poll(s)", flush=True)
                pending.discard(event_name)
            if not pending:
                break
            if time.monotonic() >= deadline:
                raise self._fail(
                    f"Events did not appear within {self.timeout}s ({attempt} polls): {', '.join(sorted(pending))}"
                )
            time.sleep(self.poll_interval)
        self.completed.append(f"{SMOKE_EVENT} and $exception ingested")

    def check_error_tracking(self) -> None:
        print("Polling for error tracking issue...", flush=True)

        def attempt():
            status, body = self.request(
                "POST",
                "/api/projects/@current/error_tracking/query/issues",
                body={
                    "status": "all",
                    "filterTestAccounts": False,
                    "dateRange": {"date_from": self.error_date_from},
                    "searchQuery": self.exception_value,
                    "limit": 1,
                },
                authenticated=True,
                timeout=15,
            )
            data = _parse_json(body) if status == 200 else None
            if isinstance(data, dict) and data.get("results"):
                return (True,)
            return f"HTTP {status}, no issue yet"

        self.poll("error tracking issue", attempt)
        print("Error tracking issue found", flush=True)
        self.completed.append("error tracking issue")

    def check_replay(self) -> None:
        session_id = str(uuid.uuid4())
        snapshot_timestamp = int(time.time() * 1000)
        print("Sending test session recording to /s/...", flush=True)
        self.capture(
            "/s/",
            [
                {
                    "token": self.project_api_token,
                    "event": "$snapshot",
                    "distinct_id": "hoggium-smoke-replay-user",
                    "$session_id": session_id,
                    "properties": {
                        "$session_id": session_id,
                        "$window_id": str(uuid.uuid4()),
                        "$snapshot_source": "web",
                        "$snapshot_data": [
                            {
                                "type": 4,
                                "timestamp": snapshot_timestamp,
                                "data": {"href": "https://example.test/hoggium-smoke", "width": 1280, "height": 720},
                            },
                            {
                                "type": 2,
                                "timestamp": snapshot_timestamp + 1_000,
                                "data": {"source": 1, "snapshot": {"html": "<html><body>Hoggium smoke</body></html>"}},
                            },
                            {
                                "type": 3,
                                "timestamp": snapshot_timestamp + 2_000,
                                "data": {"source": 2, "mutations": [{"type": "characterData", "id": 1}]},
                            },
                        ],
                    },
                }
            ],
        )

        print("Polling for session recording...", flush=True)

        def attempt():
            status, body = self.request(
                "GET",
                "/api/projects/@current/session_recordings",
                params={"session_ids": json.dumps([session_id]), "date_from": "-1d"},
                authenticated=True,
                timeout=15,
            )
            data = _parse_json(body) if status == 200 else None
            if isinstance(data, dict) and any(r.get("id") == session_id for r in data.get("results", [])):
                return (True,)
            return f"HTTP {status}, no recording yet"

        self.poll("session recording", attempt)
        print("Session recording found", flush=True)
        self.completed.append("session recording")

    def check_logs(self) -> None:
        log_body = f"hoggium_smoke_log_{time.time_ns()}"
        date_from = datetime.datetime.now(datetime.UTC).isoformat()
        print("Sending test OTLP log to /i/v1/logs...", flush=True)
        self.capture(
            "/i/v1/logs",
            {
                "resourceLogs": [
                    {
                        "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": SMOKE_SOURCE}}]},
                        "scopeLogs": [
                            {
                                "scope": {"name": SMOKE_SOURCE},
                                "logRecords": [
                                    {
                                        "timeUnixNano": str(time.time_ns()),
                                        "severityText": "INFO",
                                        "severityNumber": 9,
                                        "body": {"stringValue": log_body},
                                    }
                                ],
                            }
                        ],
                    }
                ]
            },
            params={"token": self.project_api_token or ""},
        )

        print("Polling for OTLP log...", flush=True)

        def attempt():
            status, body = self.request(
                "POST",
                "/api/projects/@current/logs/query",
                body={"query": {"dateRange": {"date_from": date_from}, "searchTerm": log_body, "limit": 1}},
                authenticated=True,
                timeout=15,
            )
            data = _parse_json(body) if status == 200 else None
            if isinstance(data, dict) and data.get("results"):
                return (True,)
            return f"HTTP {status}, no log yet"

        self.poll("OTLP log", attempt)
        print("OTLP log found", flush=True)
        self.completed.append("OTLP log")

    def check_traces(self) -> None:
        trace_id = uuid.uuid4().hex
        span_id = uuid.uuid4().hex[:16]
        date_from = datetime.datetime.now(datetime.UTC).isoformat()
        start_ns = time.time_ns()
        print("Sending test OTLP trace to /i/v1/traces...", flush=True)
        self.capture(
            "/i/v1/traces",
            {
                "resourceSpans": [
                    {
                        "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": SMOKE_SOURCE}}]},
                        "scopeSpans": [
                            {
                                "scope": {"name": SMOKE_SOURCE},
                                "spans": [
                                    {
                                        "traceId": trace_id,
                                        "spanId": span_id,
                                        "name": "hoggium-smoke-test",
                                        "kind": 1,
                                        "startTimeUnixNano": str(start_ns),
                                        "endTimeUnixNano": str(start_ns + 1_000_000),
                                        "status": {"code": 1},
                                    }
                                ],
                            }
                        ],
                    }
                ]
            },
            params={"token": self.project_api_token or ""},
        )

        print("Polling for OTLP trace...", flush=True)

        def attempt():
            status, body = self.request(
                "POST",
                "/api/projects/@current/tracing/spans/query",
                body={"query": {"dateRange": {"date_from": date_from}, "traceId": trace_id, "limit": 1}},
                authenticated=True,
                timeout=15,
            )
            data = _parse_json(body) if status == 200 else None
            if isinstance(data, dict) and data.get("results"):
                return (True,)
            return f"HTTP {status}, no trace yet"

        self.poll("OTLP trace", attempt)
        print("OTLP trace found", flush=True)
        self.completed.append("OTLP trace")

    def check_object_storage(self) -> None:
        print("Checking object storage write/read/presign round trip...", flush=True)
        setup_script = Path(__file__).with_name("hobby-ci-setup-user.py").read_text(encoding="utf-8")
        output = self.compose_exec(
            "web",
            "env",
            "PYTHONPATH=/code:/python-runtime",
            "python",
            "-",
            "--check-object-storage",
            stdin=setup_script,
            timeout=120,
        )
        marker = next((line.strip() for line in reversed(output.splitlines()) if "object_storage_ok:" in line), None)
        if not marker:
            raise self._fail(f"Object storage round trip did not confirm success: {output.strip()[:200]}")
        bucket = marker.split("object_storage_ok:", 1)[1]
        print(f"Object storage round trip passed (bucket: {bucket})", flush=True)
        self.completed.append(f"object storage ({bucket})")

    def check_memory(self, budget_mib: int) -> None:
        print("Checking Compose project container memory...", flush=True)
        output = self.compose("stats", "--no-stream", "--format", "{{.Name}} {{.MemUsage}}", timeout=120)
        usage = parse_docker_stats_memory(output)
        for name, mib in sorted(usage.items(), key=lambda item: item[1], reverse=True):
            print(f"  {mib:8.0f} MiB  {name}", flush=True)
        total_mib = sum(usage.values())
        if total_mib < MEMORY_FLOOR_MIB:
            raise self._fail(
                f"Containers report {total_mib:.0f} MiB total, which is below floor {MEMORY_FLOOR_MIB} MiB"
            )
        if total_mib > budget_mib:
            raise self._fail(
                f"Containers use {total_mib:.0f} MiB, over the {budget_mib} MiB budget. "
                "Update DEFAULT_MEMORY_BUDGET_MIB in bin/hobby-smoke.py if the increase is expected."
            )
        print(f"Containers use {total_mib:.0f} MiB of the {budget_mib} MiB budget", flush=True)
        self.completed.append(f"memory {total_mib:.0f}/{budget_mib} MiB")

    def run(self, memory_budget_mib: int | None) -> list[str]:
        self.check_preflight()
        self.check_required_services()
        self.check_kafka()
        self.check_geoip()
        self.mint_keys()
        self.check_feature_flag()
        self.check_events()
        self.check_error_tracking()
        self.check_replay()
        self.check_logs()
        self.check_traces()
        self.check_object_storage()
        if memory_budget_mib is not None:
            self.check_memory(memory_budget_mib)
        return self.completed


def parse_base_url(value: str) -> str:
    parts = urllib.parse.urlsplit(value)
    if (
        parts.scheme not in ("http", "https")
        or not parts.netloc
        or parts.path not in ("", "/")
        or parts.query
        or parts.fragment
    ):
        raise argparse.ArgumentTypeError(
            f"{value!r} must be an http(s) origin without path/query, such as http://127.0.0.1 or https://hoggium.example.test"
        )
    return f"{parts.scheme}://{parts.netloc}"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="hobby-smoke.py",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  python3 /path/to/checkout/bin/hobby-smoke.py --base-url http://127.0.0.1\n"
            "  python3 bin/hobby-smoke.py --base-url https://hoggium.example.test --install-root ./hoggium --insecure\n"
            "  python3 bin/hobby-smoke.py --base-url http://127.0.0.1 --host-header hoggium.example.test --max-memory-mib\n"
        ),
    )
    parser.add_argument(
        "--base-url",
        type=parse_base_url,
        required=True,
        help="Origin of the running Hobby instance, e.g. http://127.0.0.1 or https://hoggium.example.test (required).",
    )
    parser.add_argument(
        "--install-root",
        type=Path,
        default=Path("."),
        help="Hobby install directory containing .env and docker-compose.yml (default: current working directory).",
    )
    parser.add_argument(
        "--project",
        default=DEFAULT_PROJECT,
        help=f"Docker Compose project name for the install (default: {DEFAULT_PROJECT}).",
    )
    parser.add_argument(
        "--host-header",
        default=None,
        help="Optional HTTP Host header override (useful when targeting http://127.0.0.1 behind a named Caddy vhost).",
    )
    parser.add_argument(
        "--insecure",
        action="store_true",
        help="Disable TLS certificate verification (for self-signed or Caddy internal TLS).",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=180,
        help="Per-check polling timeout in seconds (default: 180).",
    )
    parser.add_argument(
        "--poll-interval",
        type=int,
        default=5,
        help="Seconds between poll attempts (default: 5).",
    )
    parser.add_argument(
        "--max-memory-mib",
        type=int,
        nargs="?",
        const=DEFAULT_MEMORY_BUDGET_MIB,
        default=None,
        help=(
            f"Also fail if total project container memory exceeds this many MiB "
            f"(default when flag is passed without a value: {DEFAULT_MEMORY_BUDGET_MIB})."
        ),
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.timeout <= 0 or args.poll_interval <= 0:
        print("--timeout and --poll-interval must be positive", file=sys.stderr)
        return 2
    install_root = args.install_root.resolve()
    if not install_root.is_dir():
        print(f"Install root is not a directory: {install_root}", file=sys.stderr)
        return 2
    if args.max_memory_mib is not None and args.max_memory_mib <= MEMORY_FLOOR_MIB:
        print(f"--max-memory-mib must be greater than {MEMORY_FLOOR_MIB}", file=sys.stderr)
        return 2

    smoke = HobbySmoke(
        args.base_url,
        install_root,
        args.project,
        args.timeout,
        args.poll_interval,
        insecure=args.insecure,
        host_header=args.host_header,
    )
    try:
        completed = smoke.run(args.max_memory_mib)
    except SmokeFailure as e:
        print(f"FAIL: {e}", flush=True)
        if smoke.completed:
            print(f"Passed before failure: {'; '.join(smoke.completed)}", flush=True)
        return 1
    except KeyboardInterrupt:
        print("Interrupted", file=sys.stderr)
        return 130
    print(f"OK: {'; '.join(completed)}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
