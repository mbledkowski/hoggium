from pathlib import Path
from tempfile import TemporaryDirectory

import pytest
from unittest.mock import Mock, patch

from django.contrib.gis.geoip2 import GeoIP2, GeoIP2Exception
from django.test import SimpleTestCase

from posthog.geoip import get_geoip_location, get_geoip_properties, load_geoip

FIXTURE_PATH = Path(__file__).resolve().parents[3] / "share" / "test-fixtures" / "GeoLite2-City-Test.mmdb"

us_ip = "216.160.83.56"
se_ip = "89.160.20.129"
uk_ip = "2.125.160.216"
jp_ip_v6 = "2001:218::1"
localhost_ip = "127.0.0.1"
local_network_ip = "192.168.97.2"


@pytest.mark.parametrize(
    "test_input,expected_country,expected_code",
    [
        (us_ip, "United States", "US"),
        (se_ip, "Sweden", "SE"),
        (uk_ip, "United Kingdom", "GB"),
        (jp_ip_v6, "Japan", "JP"),
    ],
)
def test_geoip_results(test_input, expected_country, expected_code):
    fixture_geoip = load_geoip(FIXTURE_PATH)
    assert fixture_geoip is not None
    with patch("posthog.geoip.geoip", fixture_geoip):
        properties = get_geoip_properties(test_input)
    assert properties["$geoip_country_name"] == expected_country
    assert properties["$geoip_country_code"] == expected_code
    assert len(properties) >= 5


class TestGeoIPDBLoadAndError(SimpleTestCase):
    def test_geoip_with_invalid_database_file_returns_successfully(self):
        mock_geoip = Mock(spec=GeoIP2)
        mock_geoip.city.side_effect = GeoIP2Exception("GeoIP file not found")
        with patch("posthog.geoip.geoip", mock_geoip):
            properties = get_geoip_properties(us_ip)

        self.assertEqual(properties, {})

    def test_load_geoip_returns_none_when_file_missing(self):
        with TemporaryDirectory() as tmpdir:
            self.assertIsNone(load_geoip(tmpdir))
            with patch("posthog.geoip.geoip", None):
                self.assertEqual(get_geoip_properties(us_ip), {})
                self.assertEqual(get_geoip_location(us_ip), {})

    def test_load_geoip_logs_and_returns_none_when_file_corrupt(self):
        with TemporaryDirectory() as tmpdir:
            corrupt_path = Path(tmpdir) / "GeoLite2-City.mmdb"
            corrupt_path.write_bytes(b"not a valid mmdb")
            with patch("posthog.geoip.logger.error") as mock_error:
                self.assertIsNone(load_geoip(tmpdir))
            mock_error.assert_called_once()
            self.assertEqual(mock_error.call_args.args[0], "geoip_database_load_failed")


class TestGeoIPError(SimpleTestCase):
    def test_geoip_on_localhost_ip_returns_successfully(self):
        properties = get_geoip_properties(localhost_ip)

        self.assertEqual(properties, {})

    def test_geoip_on_local_network_ip_returns_successfully(self):
        properties = get_geoip_properties(local_network_ip)

        self.assertEqual(properties, {})

    def test_geoip_on_invalid_ip_returns_successfully(self):
        properties = get_geoip_properties(None)

        self.assertEqual(properties, {})
