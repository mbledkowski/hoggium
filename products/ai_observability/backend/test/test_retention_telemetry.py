from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from parameterized import parameterized

from products.ai_observability.backend.tasks import dataset_retention, offline_payload_retention

TEST_CAPTURE_API_KEY = "phc_test_self_capture"
TEST_CAPTURE_HOST = "http://localhost:8010"


class TestRetentionTelemetry(SimpleTestCase):
    @parameterized.expand([(job, region) for job in ("datasets", "offline_payloads") for region in ("US", "EU", None)])
    def test_cleanup_events_are_captured_locally_with_the_origin_region(self, job: str, region: str | None) -> None:
        module, sweep, task = (
            (dataset_retention, "DatasetRetention", dataset_retention.expire_datasets)
            if job == "datasets"
            else (
                offline_payload_retention,
                "OfflinePayloadRetention",
                offline_payload_retention.expire_offline_evaluation_payloads,
            )
        )

        with (
            override_settings(CLOUD_DEPLOYMENT=region),
            patch(f"{module.__name__}.{sweep}.run"),
            patch(f"{module.__name__}.get_instance_region", return_value=region),
            patch(
                "posthog.ph_client.self_capture_credentials", return_value=(TEST_CAPTURE_API_KEY, TEST_CAPTURE_HOST)
            ),
            patch("posthoganalytics.Posthog") as posthog_client,
        ):
            task()

        posthog_client.assert_called_once()
        # Every region's events land in this instance's own project.
        assert posthog_client.call_args.kwargs["host"] == TEST_CAPTURE_HOST
        assert posthog_client.call_args.args[0] == TEST_CAPTURE_API_KEY
        assert posthog_client.call_args.kwargs["super_properties"]["region"] == (region or "US")
        event = posthog_client.call_args.kwargs["before_send"](
            {"event": "dataset retention cleanup", "properties": {"retention_days": 30}}
        )
        assert event["properties"]["retention_days"] == 30
