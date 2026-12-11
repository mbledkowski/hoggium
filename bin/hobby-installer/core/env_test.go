package core

import (
	"errors"
	"os"
	"strings"
	"testing"
)

func TestDedicatedSecretsAreGeneratedAndKept(t *testing.T) {
	for _, key := range []string{
		"INTERNAL_REQUEST_TOKEN",
		"RECORDING_API_JWT_SECRET",
		"OBJECT_STORAGE_ACCESS_KEY_ID",
		"OBJECT_STORAGE_SECRET_ACCESS_KEY",
	"PAGE_RENDERER_TOKEN",
	"OBJECT_STORAGE_REPLAY_ACCESS_KEY_ID",
	"OBJECT_STORAGE_REPLAY_SECRET_ACCESS_KEY",
	"OBJECT_STORAGE_CYMBAL_ACCESS_KEY_ID",
	"OBJECT_STORAGE_CYMBAL_SECRET_ACCESS_KEY",
		"CDP_SEALED_STATE_KEYS",
	} {
		cases := []struct {
			name      string
			existing  string
			wantValue string
		}{
			{name: "fresh install generates it"},
			{name: "upgrade adds it when missing", existing: "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\n"},
			{
				name:      "upgrade keeps an existing value",
				existing:  "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\n" + key + "=keep-me\n",
				wantValue: "keep-me",
			},
		}

		for _, tc := range cases {
			t.Run(key+"/"+tc.name, func(t *testing.T) {
				t.Chdir(t.TempDir())

				if tc.existing == "" {
					config, err := NewEnvConfig("example.com", "latest")
					if err != nil {
						t.Fatal(err)
					}
					if err := config.WriteEnvFile(); err != nil {
						t.Fatal(err)
					}
				} else {
					if err := os.WriteFile(".env", []byte(tc.existing), 0600); err != nil {
						t.Fatal(err)
					}
					if err := UpdateEnvForUpgrade(""); err != nil {
						t.Fatal(err)
					}
				}

				value := ReadEnvValue(key)
				if tc.wantValue != "" && value != tc.wantValue {
					t.Fatalf("%s = %q, want %q", key, value, tc.wantValue)
				}
				if value == "" || value == ReadEnvValue("HOGGIUM_SECRET") {
					t.Fatalf("%s = %q, want a value of its own", key, value)
				}
				// The node service builds a Fernet key from it, which takes exactly 32 characters.
				if key == "CDP_SEALED_STATE_KEYS" && tc.wantValue == "" && len(value) != 32 {
					t.Fatalf("%s = %q, want 32 characters", key, value)
				}
			})
		}
	}
}

func TestUpgradeRestrictsEnvToOwner(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile(".env", []byte("HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\n"), 0644); err != nil {
		t.Fatal(err)
	}
	// os.WriteFile applies the umask, so set the mode of an older install explicitly.
	if err := os.Chmod(".env", 0644); err != nil {
		t.Fatal(err)
	}

	if err := UpdateEnvForUpgrade(""); err != nil {
		t.Fatal(err)
	}

	info, err := os.Stat(".env")
	if err != nil {
		t.Fatal(err)
	}
	if mode := info.Mode().Perm(); mode != 0600 {
		t.Fatalf(".env mode = %o, want 600", mode)
	}
}

func TestUpgradeReplacesSharedObjectStorageKeys(t *testing.T) {
	t.Chdir(t.TempDir())
	existing := "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\n" +
		"OBJECT_STORAGE_ACCESS_KEY_ID=object_storage_root_user\n" +
		"OBJECT_STORAGE_SECRET_ACCESS_KEY=\"object_storage_root_password\"\n"
	if err := os.WriteFile(".env", []byte(existing), 0600); err != nil {
		t.Fatal(err)
	}

	if err := UpdateEnvForUpgrade(""); err != nil {
		t.Fatal(err)
	}

	data, err := os.ReadFile(".env")
	if err != nil {
		t.Fatal(err)
	}
	for key, shared := range map[string]string{
		"OBJECT_STORAGE_ACCESS_KEY_ID":     "object_storage_root_user",
		"OBJECT_STORAGE_SECRET_ACCESS_KEY": "object_storage_root_password",
	} {
		if value := ReadEnvValue(key); value == "" || value == shared {
			t.Errorf("%s = %q, want a generated value", key, value)
		}
		if n := strings.Count(string(data), key+"="); n != 1 {
			t.Errorf(".env has %d %s lines, want 1:\n%s", n, key, data)
		}
	}
}

func TestUpdateEnvForUpgradeCaddyKeys(t *testing.T) {
	tests := []struct {
		name    string
		env     string
		want    []string
		notWant []string
	}{
		{
			name: "backfills caddy keys from domain and tls block",
			env:  "DOMAIN=hoggium.example.com\nTLS_BLOCK=\"acme_ca https://acme.example.com/directory\"\n",
			want: []string{
				`CADDY_HOST="hoggium.example.com, http://, https://"`,
				`CADDY_TLS_BLOCK="acme_ca https://acme.example.com/directory"`,
			},
		},
		{
			name:    "keeps existing caddy host",
			env:     "DOMAIN=hoggium.example.com\nCADDY_HOST=\"custom.example.com\"\n",
			want:    []string{`CADDY_HOST="custom.example.com"`},
			notWant: []string{"hoggium.example.com, http://"},
		},
		{
			name: "replaces blank caddy keys",
			env:  "DOMAIN=hoggium.example.com\nTLS_BLOCK=internal\nCADDY_HOST=\nCADDY_TLS_BLOCK=\"\"\n",
			want: []string{
				`CADDY_HOST="hoggium.example.com, http://, https://"`,
				`CADDY_TLS_BLOCK="internal"`,
			},
			notWant: []string{"CADDY_HOST=\n", "CADDY_TLS_BLOCK=\"\"\n"},
		},
		{
			name: "replaces quoted empty caddy host without trailing newline",
			env:  "DOMAIN=hoggium.example.com\nCADDY_HOST=''",
			want: []string{`CADDY_HOST="hoggium.example.com, http://, https://"`},
		},
		{
			name: "replaces the effective blank duplicate",
			env:  "DOMAIN=hoggium.example.com\nCADDY_HOST=custom.example.com\nCADDY_HOST=\n",
			want: []string{`CADDY_HOST="hoggium.example.com, http://, https://"`},
		},
		{
			name: "keeps the effective custom duplicate",
			env:  "DOMAIN=hoggium.example.com\nCADDY_HOST=\nCADDY_HOST=custom.example.com\n",
			want: []string{`CADDY_HOST=custom.example.com`},
		},
		{
			name:    "skips caddy keys without domain or tls block",
			env:     "TLS_BLOCK=\n",
			notWant: []string{"CADDY_HOST=", "CADDY_TLS_BLOCK="},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			if err := os.WriteFile(".env", []byte(tt.env), 0600); err != nil {
				t.Fatal(err)
			}

			if err := UpdateEnvForUpgrade(""); err != nil {
				t.Fatal(err)
			}
			firstData, err := os.ReadFile(".env")
			if err != nil {
				t.Fatal(err)
			}
			if err := UpdateEnvForUpgrade(""); err != nil {
				t.Fatal(err)
			}

			data, err := os.ReadFile(".env")
			if err != nil {
				t.Fatal(err)
			}
			got := string(data)
			if got != string(firstData) {
				t.Errorf("expected second upgrade to keep .env unchanged, got:\n%s", got)
			}
			for _, w := range tt.want {
				if !strings.Contains(got, w+"\n") {
					t.Errorf("expected .env to contain %q, got:\n%s", w, got)
				}
				parts := strings.SplitN(w, "=", 2)
				if actual := ReadEnvValue(parts[0]); actual != strings.Trim(parts[1], "\"'") {
					t.Errorf("expected effective %s value %q, got %q", parts[0], parts[1], actual)
				}
			}
			for _, nw := range tt.notWant {
				if strings.Contains(got, nw) {
					t.Errorf("expected .env not to contain %q, got:\n%s", nw, got)
				}
			}
		})
	}
}

func TestBatchExportsStayOnUnlessTheInstallHasNone(t *testing.T) {
	cases := []struct {
		name  string
		count string
		err   error
		want  bool
	}{
		{"no batch exports", "0\n", nil, false},
		{"some batch exports", "3\n", nil, true},
		{"database not reachable", "", errors.New("exit status 1"), true},
		{"unreadable output", "", nil, true},
	}
	for _, c := range cases {
		if got := keepBatchExportsEnabled(c.count, c.err); got != c.want {
			t.Errorf("%s: keepBatchExportsEnabled(%q, %v) = %v, want %v", c.name, c.count, c.err, got, c.want)
		}
	}
}

func TestEnvHasKeyCountsAnEmptyValueAsSet(t *testing.T) {
	cases := []struct {
		name string
		env  string
		want bool
	}{
		{"absent", "DOMAIN=example.com\n", false},
		{"commented out", "#BATCH_EXPORTS_ENABLED=true\n", false},
		{"empty value", "BATCH_EXPORTS_ENABLED=\n", true},
		{"set value", "BATCH_EXPORTS_ENABLED=false\n", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			if err := os.WriteFile(".env", []byte(c.env), 0600); err != nil {
				t.Fatal(err)
			}
			if got := envHasKey("BATCH_EXPORTS_ENABLED"); got != c.want {
				t.Errorf("envHasKey = %v, want %v", got, c.want)
			}
		})
	}
}

func TestUpgradePreservesMirrors(t *testing.T) {
	tests := []struct {
		name            string
		env             string
		opts            UpgradeEnvOptions
		callerEnv       map[string]string
		createOverride  bool
		wantAppReg      string
		wantNodeReg     string
		wantAppTag      string
		wantNodeTag     string
		wantComposeFile string
		wantAppMirror   bool
		wantNodeMirror  bool
	}{
		{
			name:            "intentional fork GHCR app and node mirrors are preserved and persist COMPOSE_FILE",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL='ghcr.io/mbledkowski/hoggium'\nNODE_IMAGES_REGISTRY_URL=\"ghcr.io/mbledkowski/hoggium-node\"\n",
			wantAppReg:      "ghcr.io/mbledkowski/hoggium",
			wantNodeReg:     "ghcr.io/mbledkowski/hoggium-node",
			wantAppTag:      "latest",
			wantNodeTag:     "latest",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml",
			wantAppMirror:   true,
			wantNodeMirror:  true,
		},
		{
			name:            "implicit Go default version preserves pinned mirror tags",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=ghcr.io/mbledkowski/hoggium\nHOGGIUM_APP_TAG=1.0.0-build20261202\nNODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node\nHOGGIUM_NODE_TAG=1.0.0-build20261202\n",
			opts:            UpgradeEnvOptions{Version: "latest", VersionExplicit: false},
			wantAppReg:      "ghcr.io/mbledkowski/hoggium",
			wantNodeReg:     "ghcr.io/mbledkowski/hoggium-node",
			wantAppTag:      "1.0.0-build20261202",
			wantNodeTag:     "1.0.0-build20261202",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml",
			wantAppMirror:   true,
			wantNodeMirror:  true,
		},
		{
			name:            "explicit version flag and HOGGIUM_NODE_TAG env update and persist mirror tags",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=ghcr.io/mbledkowski/hoggium\nHOGGIUM_APP_TAG=old-sha\nNODE_IMAGES_REGISTRY_URL=ghcr.io/mbledkowski/hoggium-node\nHOGGIUM_NODE_TAG=old-sha\n",
			opts:            UpgradeEnvOptions{Version: "new-sha", VersionExplicit: true},
			callerEnv:       map[string]string{"HOGGIUM_NODE_TAG": "new-node-sha"},
			wantAppReg:      "ghcr.io/mbledkowski/hoggium",
			wantNodeReg:     "ghcr.io/mbledkowski/hoggium-node",
			wantAppTag:      "new-sha",
			wantNodeTag:     "new-node-sha",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml",
			wantAppMirror:   true,
			wantNodeMirror:  true,
		},
		{
			name:            "explicit HOGGIUM_APP_TAG env updates mirror tag when CLI version is implicit",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=registry.example.com/hoggium\nHOGGIUM_APP_TAG=v1.0.0\n",
			opts:            UpgradeEnvOptions{Version: "latest", VersionExplicit: false},
			callerEnv:       map[string]string{"HOGGIUM_APP_TAG": "v2.0.0"},
			wantAppReg:      "registry.example.com/hoggium",
			wantAppTag:      "v2.0.0",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml",
			wantAppMirror:   true,
		},
		{
			name:            "source local default transitions to latest when switching to mirror",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=registry.example.com/hoggium\nHOGGIUM_APP_TAG=local\nNODE_IMAGES_REGISTRY_URL=registry.example.com/hoggium-node\nHOGGIUM_NODE_TAG=local\n",
			opts:            UpgradeEnvOptions{Version: "latest", VersionExplicit: false},
			wantAppReg:      "registry.example.com/hoggium",
			wantNodeReg:     "registry.example.com/hoggium-node",
			wantAppTag:      "latest",
			wantNodeTag:     "latest",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml",
			wantAppMirror:   true,
			wantNodeMirror:  true,
		},
		{
			name:            "source local default transitions to selected tag when explicitly provided",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=registry.example.com/hoggium\nHOGGIUM_APP_TAG=local\nNODE_IMAGES_REGISTRY_URL=registry.example.com/hoggium-node\nHOGGIUM_NODE_TAG=local\n",
			opts:            UpgradeEnvOptions{Version: "v3.1.0", VersionExplicit: true},
			callerEnv:       map[string]string{"HOGGIUM_NODE_TAG": "v3.1.0"},
			wantAppReg:      "registry.example.com/hoggium",
			wantNodeReg:     "registry.example.com/hoggium-node",
			wantAppTag:      "v3.1.0",
			wantNodeTag:     "v3.1.0",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml",
			wantAppMirror:   true,
			wantNodeMirror:  true,
		},
		{
			name:            "existing docker-compose.override.yml is preserved in persisted COMPOSE_FILE",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=registry.example.com/hoggium\nHOGGIUM_APP_TAG=v2.0.0\n",
			createOverride:  true,
			wantAppReg:      "registry.example.com/hoggium",
			wantAppTag:      "v2.0.0",
			wantComposeFile: "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.override.yml",
			wantAppMirror:   true,
		},
		{
			name:            "custom COMPOSE_FILE entries survive switching between mirror and source",
			env:             "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nREGISTRY_URL=hoggium-local/app\nHOGGIUM_APP_TAG=local\nCOMPOSE_FILE=docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.custom.yml\n",
			wantAppReg:      DefaultAppRegistry,
			wantAppTag:      "local",
			wantComposeFile: "docker-compose.yml:docker-compose.custom.yml",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			t.Setenv("REGISTRY_URL", "")
			t.Setenv("NODE_IMAGES_REGISTRY_URL", "")
			t.Setenv("HOGGIUM_APP_TAG", "")
			t.Setenv("HOGGIUM_NODE_TAG", "")
			t.Setenv("COMPOSE_FILE", "")
			for k, v := range tt.callerEnv {
				t.Setenv(k, v)
			}
			if tt.createOverride {
				if err := os.WriteFile("docker-compose.override.yml", []byte("services: {}\n"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			if err := os.WriteFile(".env", []byte(tt.env), 0600); err != nil {
				t.Fatal(err)
			}
			if err := UpdateEnvForUpgradeWithOptions(tt.opts); err != nil {
				t.Fatal(err)
			}
			firstData, err := os.ReadFile(".env")
			if err != nil {
				t.Fatal(err)
			}
			if err := UpdateEnvForUpgradeWithOptions(tt.opts); err != nil {
				t.Fatal(err)
			}
			secondData, err := os.ReadFile(".env")
			if err != nil {
				t.Fatal(err)
			}
			if string(secondData) != string(firstData) {
				t.Fatalf("expected idempotent upgrade, got diff:\n%s", secondData)
			}
			if got := ReadEnvValue("REGISTRY_URL"); got != tt.wantAppReg {
				t.Errorf("REGISTRY_URL = %q, want %q", got, tt.wantAppReg)
			}
			if got := ReadEnvValue("NODE_IMAGES_REGISTRY_URL"); got != tt.wantNodeReg {
				t.Errorf("NODE_IMAGES_REGISTRY_URL = %q, want %q", got, tt.wantNodeReg)
			}
			if got := ReadEnvValue("HOGGIUM_APP_TAG"); got != tt.wantAppTag {
				t.Errorf("HOGGIUM_APP_TAG = %q, want %q", got, tt.wantAppTag)
			}
			if tt.wantNodeTag != "" {
				if got := ReadEnvValue("HOGGIUM_NODE_TAG"); got != tt.wantNodeTag {
					t.Errorf("HOGGIUM_NODE_TAG = %q, want %q", got, tt.wantNodeTag)
				}
			}
			if got := ReadEnvValue("COMPOSE_FILE"); got != tt.wantComposeFile {
				t.Errorf("COMPOSE_FILE = %q, want %q", got, tt.wantComposeFile)
			}
			if got := ReadEnvValue("COMPOSE_PROJECT_NAME"); got != ComposeProjectName {
				t.Errorf("COMPOSE_PROJECT_NAME = %q, want %q", got, ComposeProjectName)
			}
			if got := IsAppMirrored(); got != tt.wantAppMirror {
				t.Errorf("IsAppMirrored() = %v, want %v", got, tt.wantAppMirror)
			}
			if got := IsNodeMirrored(); got != tt.wantNodeMirror {
				t.Errorf("IsNodeMirrored() = %v, want %v", got, tt.wantNodeMirror)
			}
		})
	}
}

func TestUpgradePreservesCustomComposeProject(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("REGISTRY_URL", "")
	t.Setenv("NODE_IMAGES_REGISTRY_URL", "")
	t.Setenv("HOGGIUM_APP_TAG", "")
	t.Setenv("HOGGIUM_NODE_TAG", "")
	t.Setenv("COMPOSE_FILE", "")
	// An ambient project must not leak into the upgrade either.
	t.Setenv("COMPOSE_PROJECT_NAME", "ambient-other")
	existing := "HOGGIUM_SECRET=s3cret\nDOMAIN=example.com\nCOMPOSE_PROJECT_NAME=custom-hobby\n"
	if err := os.WriteFile(".env", []byte(existing), 0600); err != nil {
		t.Fatal(err)
	}
	if err := UpdateEnvForUpgrade(""); err != nil {
		t.Fatal(err)
	}
	if got := ReadEnvValue("COMPOSE_PROJECT_NAME"); got != "custom-hobby" {
		t.Fatalf("COMPOSE_PROJECT_NAME = %q, want custom-hobby (installed identity preserved)", got)
	}
	data, err := os.ReadFile(".env")
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(data), "COMPOSE_PROJECT_NAME="); n != 1 {
		t.Fatalf(".env has %d COMPOSE_PROJECT_NAME lines, want 1:\n%s", n, data)
	}
}

func TestFreshMirrorInstallPersistsComposeFile(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("REGISTRY_URL", "ghcr.io/mbledkowski/hoggium")
	t.Setenv("NODE_IMAGES_REGISTRY_URL", "ghcr.io/mbledkowski/hoggium-node")
	t.Setenv("HOGGIUM_NODE_TAG", "")
	if err := os.WriteFile("docker-compose.override.yml", []byte("services: {}\n"), 0600); err != nil {
		t.Fatal(err)
	}

	cfg, err := NewEnvConfig("example.com", "latest")
	if err != nil {
		t.Fatal(err)
	}
	if err := cfg.WriteEnvFile(); err != nil {
		t.Fatal(err)
	}

	want := "docker-compose.yml:docker-compose.mirror-app.yml:docker-compose.mirror-node.yml:docker-compose.override.yml"
	if got := ReadEnvValue("COMPOSE_FILE"); got != want {
		t.Fatalf("COMPOSE_FILE = %q, want %q", got, want)
	}
	if got := ReadEnvValue("COMPOSE_PROJECT_NAME"); got != ComposeProjectName {
		t.Fatalf("COMPOSE_PROJECT_NAME = %q, want %q", got, ComposeProjectName)
	}
}
