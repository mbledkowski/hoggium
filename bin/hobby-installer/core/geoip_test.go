package core

import (
	"os"
	"testing"
)

var completeMMDB = []byte("search tree and data section" + mmdbMetadataMarker + "metadata")

func TestGeoIPExistsNeedsACompleteDatabase(t *testing.T) {
	cases := []struct {
		name    string
		content []byte
		dir     bool
		want    bool
	}{
		{name: "missing", want: false},
		{name: "empty file", content: []byte{}, want: false},
		{name: "file cut off before the metadata", content: completeMMDB[:20], want: false},
		{name: "directory", dir: true, want: false},
		{name: "complete file", content: completeMMDB, want: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			if err := os.MkdirAll(shareDir, 0755); err != nil {
				t.Fatal(err)
			}
			if tc.dir {
				if err := os.Mkdir(mmdbFile, 0755); err != nil {
					t.Fatal(err)
				}
			}
			if tc.content != nil {
				if err := os.WriteFile(mmdbFile, tc.content, 0644); err != nil {
					t.Fatal(err)
				}
			}

			if got := GeoIPExists(); got != tc.want {
				t.Errorf("GeoIPExists() = %v, want %v", got, tc.want)
			}
		})
	}
}
