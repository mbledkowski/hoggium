package core

import (
	"bytes"
	"os"
)

const (
	shareDir = "./share"
	mmdbFile = "./share/GeoLite2-City.mmdb"
	// A MaxMind DB file ends with a metadata section that starts with this marker, and the format
	// limits that section to 128 KiB. A file cut short loses the marker.
	mmdbMetadataMarker  = "\xab\xcd\xefMaxMind.com"
	mmdbMetadataMaxSize = 128 * 1024
)

// EnsureGeoIPDir creates the local GeoIP input directory. The installer never downloads a
// database: an operator places a licensed GeoLite2-City file here to enable IP geolocation.
func EnsureGeoIPDir() error {
	return os.MkdirAll(shareDir, 0755)
}

// GeoIPExists reports whether the GeoIP database is complete. feature-flags exits when it cannot
// open the database, and an earlier failed download can leave an empty or cut-off file.
func GeoIPExists() bool {
	return isCompleteMMDB(mmdbFile)
}

func isCompleteMMDB(path string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	start := max(info.Size()-mmdbMetadataMaxSize, 0)
	tail := make([]byte, info.Size()-start)
	if _, err := f.ReadAt(tail, start); err != nil {
		return false
	}
	return bytes.Contains(tail, []byte(mmdbMetadataMarker))
}
