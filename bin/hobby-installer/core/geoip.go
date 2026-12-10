package core

import "os"

const (
	shareDir = "./share"
	mmdbFile = "./share/GeoLite2-City.mmdb"
)

// EnsureGeoIPDir creates the local GeoIP input directory. The installer never downloads a
// database: an operator places a licensed GeoLite2-City file here to enable IP geolocation.
func EnsureGeoIPDir() error {
	return os.MkdirAll(shareDir, 0755)
}

func GeoIPExists() bool {
	return FileExists(mmdbFile)
}
