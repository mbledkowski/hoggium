package core

import (
	"os"
	"reflect"
	"strings"
	"testing"
)

func TestFindLegacyObjectStorageVolume(t *testing.T) {
	tests := []struct {
		name    string
		volumes []string
		want    string
	}{
		{
			// The SeaweedFS replacement mounts objectstorage-data. Matching it would make
			// the installer warn forever and point a salvage run at the live volume.
			name:    "ignores the seaweedfs volume",
			volumes: []string{"posthog_objectstorage-data", "posthog_postgres-data"},
			want:    "",
		},
		{
			name:    "finds the compose-prefixed minio volume",
			volumes: []string{"posthog_objectstorage-data", "posthog_objectstorage"},
			want:    "posthog_objectstorage",
		},
		{
			name:    "finds an unprefixed minio volume",
			volumes: []string{"objectstorage"},
			want:    "objectstorage",
		},
		{
			name:    "tolerates the blank line docker volume ls leaves",
			volumes: []string{"posthog_objectstorage", ""},
			want:    "posthog_objectstorage",
		},
		{
			name:    "reports nothing on a new install",
			volumes: []string{},
			want:    "",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := findLegacyObjectStorageVolume(tt.volumes); got != tt.want {
				t.Errorf("findLegacyObjectStorageVolume(%v) = %q, want %q", tt.volumes, got, tt.want)
			}
		})
	}
}

func TestComposeFileArgsAndCommandsForMirrorModes(t *testing.T) {
	cases := []struct {
		name      string
		env       string
		wantFiles []string
	}{
		{
			name:      "source build default",
			env:       "REGISTRY_URL=hoggium-local/app\n",
			wantFiles: []string{"-f", "docker-compose.yml"},
		},
		{
			name:      "django mirror only",
			env:       "REGISTRY_URL=registry.example.com/hoggium\n",
			wantFiles: []string{"-f", "docker-compose.yml", "-f", "docker-compose.mirror-app.yml"},
		},
		{
			name:      "node mirror only",
			env:       "REGISTRY_URL=hoggium-local/app\nNODE_IMAGES_REGISTRY_URL=registry.example.com/hoggium-node\n",
			wantFiles: []string{"-f", "docker-compose.yml", "-f", "docker-compose.mirror-node.yml"},
		},
		{
			name:      "both django and node mirrored",
			env:       "REGISTRY_URL=registry.example.com/hoggium\nNODE_IMAGES_REGISTRY_URL=registry.example.com/hoggium-node\n",
			wantFiles: []string{"-f", "docker-compose.yml", "-f", "docker-compose.mirror-app.yml", "-f", "docker-compose.mirror-node.yml"},
		},
		{
			name:      "preserves user custom compose file from persisted COMPOSE_FILE",
			env:       "REGISTRY_URL=ghcr.io/mbledkowski/hoggium\nCOMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.custom.yml\n",
			wantFiles: []string{"-f", "docker-compose.yml", "-f", "docker-compose.mirror-app.yml", "-f", "docker-compose.custom.yml"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			t.Setenv("REGISTRY_URL", "")
			t.Setenv("NODE_IMAGES_REGISTRY_URL", "")
			if err := os.WriteFile(".env", []byte(tc.env), 0600); err != nil {
				t.Fatal(err)
			}
			if got := ComposeFileArgs(); !reflect.DeepEqual(got, tc.wantFiles) {
				t.Fatalf("ComposeFileArgs() = %v, want %v", got, tc.wantFiles)
			}

			mock := newMockRunner()
			cleanup := setupMock(t, mock)
			defer cleanup()

			if err := DockerComposePull(); err != nil {
				t.Fatal(err)
			}
			if err := DockerComposeBuild(); err != nil {
				t.Fatal(err)
			}
			if err := DockerComposeUpWithRetry(1); err != nil {
				t.Fatal(err)
			}

			wantFileStr := strings.Join(tc.wantFiles, " ")
			for _, suffix := range []string{"pull --ignore-buildable", "build", "up -d --remove-orphans"} {
				found := false
				for _, call := range mock.calls {
					if strings.Contains(call, wantFileStr+" "+suffix) {
						found = true
						break
					}
				}
				if !found {
					t.Errorf("expected call containing %q, got calls: %v", wantFileStr+" "+suffix, mock.calls)
				}
			}
		})
	}
}
