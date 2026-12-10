package geo_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/posthog/posthog/livestream/geo"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testFixturePath(t *testing.T) string {
	t.Helper()
	path := filepath.Join("..", "..", "share", "test-fixtures", "GeoLite2-City-Test.mmdb")
	_, err := os.Stat(path)
	require.NoError(t, err, "pinned MaxMind test fixture missing")
	return path
}

func TestNewMaxMindGeoLocator_FixtureLookups(t *testing.T) {
	locator, err := geo.NewMaxMindGeoLocator(testFixturePath(t))
	require.NoError(t, err)
	t.Cleanup(func() { _ = locator.Close() })

	tests := []struct {
		name        string
		ip          string
		countryCode string
		lat         float64
		lng         float64
	}{
		{name: "ipv4 US", ip: "216.160.83.56", countryCode: "US", lat: 47.2513, lng: -122.3149},
		{name: "ipv4 SE", ip: "89.160.20.129", countryCode: "SE", lat: 58.4167, lng: 15.6167},
		{name: "ipv6 JP", ip: "2001:218::1", countryCode: "JP", lat: 35.68536, lng: 139.75309},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result, err := locator.Lookup(tt.ip)
			require.NoError(t, err)
			assert.Equal(t, tt.countryCode, result.CountryCode)
			assert.InDelta(t, tt.lat, result.Latitude, 0.001)
			assert.InDelta(t, tt.lng, result.Longitude, 0.001)
		})
	}

	t.Run("invalid IP returns error", func(t *testing.T) {
		result, err := locator.Lookup("invalid_ip")
		assert.EqualError(t, err, "invalid IP address")
		assert.Equal(t, geo.GeoLookupResult{}, result)
	})
}

func TestNewMaxMindGeoLocator_ErrorOnMissingFile(t *testing.T) {
	locator, err := geo.NewMaxMindGeoLocator(filepath.Join(t.TempDir(), "missing.mmdb"))
	assert.Error(t, err)
	assert.Nil(t, locator)
}

func TestOpenOptionalMaxMindGeoLocator(t *testing.T) {
	t.Run("returns locator for valid fixture", func(t *testing.T) {
		locator := geo.OpenOptionalMaxMindGeoLocator(testFixturePath(t))
		require.NotNil(t, locator)
		if closer, ok := locator.(*geo.MaxMindLocator); ok {
			t.Cleanup(func() { _ = closer.Close() })
		}

		result, err := locator.Lookup("216.160.83.56")
		require.NoError(t, err)
		assert.Equal(t, "US", result.CountryCode)
	})

	t.Run("returns nil when path is empty", func(t *testing.T) {
		assert.Nil(t, geo.OpenOptionalMaxMindGeoLocator(""))
	})

	t.Run("returns nil when file is missing", func(t *testing.T) {
		assert.Nil(t, geo.OpenOptionalMaxMindGeoLocator(filepath.Join(t.TempDir(), "missing.mmdb")))
	})

	t.Run("returns nil when file is corrupt", func(t *testing.T) {
		corruptPath := filepath.Join(t.TempDir(), "corrupt.mmdb")
		require.NoError(t, os.WriteFile(corruptPath, []byte("not a valid mmdb"), 0o600))
		assert.Nil(t, geo.OpenOptionalMaxMindGeoLocator(corruptPath))
	})
}
