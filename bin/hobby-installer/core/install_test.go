package core

import (
	"os"
	"strings"
	"testing"
)

func TestRejectLegacyInstall(t *testing.T) {
	t.Run("refuses an old upstream checkout", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.MkdirAll("posthog", 0755); err != nil {
			t.Fatal(err)
		}

		err := RejectLegacyInstall()
		if err == nil || !strings.Contains(err.Error(), "Existing installations are not upgraded in place") {
			t.Fatalf("expected the legacy-install refusal, got %v", err)
		}
	})

	t.Run("refuses an old secret key", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile(".env", []byte("POSTHOG_SECRET=old\n"), 0600); err != nil {
			t.Fatal(err)
		}

		err := RejectLegacyInstall()
		if err == nil || !strings.Contains(err.Error(), "Existing installations are not upgraded in place") {
			t.Fatalf("expected the legacy-install refusal, got %v", err)
		}
	})

	t.Run("accepts a fresh directory", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := RejectLegacyInstall(); err != nil {
			t.Fatalf("expected a fresh install to pass, got %v", err)
		}
	})

	t.Run("accepts an existing Hoggium install", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile(".env", []byte("HOGGIUM_SECRET=current\n"), 0600); err != nil {
			t.Fatal(err)
		}

		if err := RejectLegacyInstall(); err != nil {
			t.Fatalf("expected a Hoggium install to pass, got %v", err)
		}
	})
	t.Run("refuses an existing stack without a recorded project", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile("docker-compose.yml", []byte("services: {}\n"), 0600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("COMPOSE_PROJECT_NAME", "ambient-other")
		if err := RejectLegacyInstall(); err == nil {
			t.Fatal("expected an ambiguous project to be refused")
		}
	})
}

func TestInstalledComposeProject(t *testing.T) {
	t.Run("preserves a custom project from .env", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile(".env", []byte("COMPOSE_PROJECT_NAME=custom-hobby\n"), 0600); err != nil {
			t.Fatal(err)
		}
		if got := InstalledComposeProject(); got != "custom-hobby" {
			t.Fatalf("InstalledComposeProject() = %q, want custom-hobby", got)
		}
	})

	t.Run("defaults when .env has no project", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile(".env", []byte("HOGGIUM_SECRET=current\n"), 0600); err != nil {
			t.Fatal(err)
		}
		if got := InstalledComposeProject(); got != ComposeProjectName {
			t.Fatalf("InstalledComposeProject() = %q, want %q", got, ComposeProjectName)
		}
	})

	t.Run("ignores an ambient project and pins the installed one", func(t *testing.T) {
		t.Chdir(t.TempDir())
		if err := os.WriteFile(".env", []byte("COMPOSE_PROJECT_NAME=custom-hobby\n"), 0600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("COMPOSE_PROJECT_NAME", "ambient-other")
		PinInstalledComposeProject()
		if got := os.Getenv("COMPOSE_PROJECT_NAME"); got != "custom-hobby" {
			t.Fatalf("COMPOSE_PROJECT_NAME = %q, want custom-hobby", got)
		}
		if got := os.Getenv("HOGGIUM_COMPOSE_PROJECT"); got != "custom-hobby" {
			t.Fatalf("HOGGIUM_COMPOSE_PROJECT = %q, want custom-hobby", got)
		}
	})
}
