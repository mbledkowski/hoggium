package core

import (
	"fmt"
	"os"
	"strings"
	"testing"
)

type mockCmdRunner struct {
	calls     []string
	responses map[string]mockResponse
}

type mockResponse struct {
	output string
	err    error
}

func newMockRunner() *mockCmdRunner {
	return &mockCmdRunner{responses: make(map[string]mockResponse)}
}

func (m *mockCmdRunner) runCmdDir(dir string, name string, args ...string) (string, error) {
	key := fmt.Sprintf("%s:%s %s", dir, name, strings.Join(args, " "))
	m.calls = append(m.calls, key)
	if resp, ok := m.responses[key]; ok {
		return resp.output, resp.err
	}
	return "", nil
}

func (m *mockCmdRunner) runCmd(name string, args ...string) (string, error) {
	key := fmt.Sprintf(":%s %s", name, strings.Join(args, " "))
	m.calls = append(m.calls, key)
	if resp, ok := m.responses[key]; ok {
		return resp.output, resp.err
	}
	return "", nil
}

func (m *mockCmdRunner) on(key string, output string, err error) {
	m.responses[key] = mockResponse{output: output, err: err}
}

func (m *mockCmdRunner) assertCalled(t *testing.T, key string) {
	t.Helper()
	for _, call := range m.calls {
		if call == key {
			return
		}
	}
	t.Errorf("expected call %q not found in %v", key, m.calls)
}

func (m *mockCmdRunner) assertNotCalled(t *testing.T, key string) {
	t.Helper()
	for _, call := range m.calls {
		if call == key {
			t.Errorf("unexpected call %q found in %v", key, m.calls)
			return
		}
	}
}

func setupMock(t *testing.T, m *mockCmdRunner) func() {
	t.Helper()
	origRunCmd := runCmd
	origRunCmdDir := runCmdDir
	runCmd = m.runCmd
	runCmdDir = m.runCmdDir
	return func() {
		runCmd = origRunCmd
		runCmdDir = origRunCmdDir
	}
}

func setupHoggiumDir(t *testing.T) func() {
	t.Helper()
	origDir, _ := os.Getwd()
	tmpDir := t.TempDir()
	if err := os.Chdir(tmpDir); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(InstallDir, 0755); err != nil {
		t.Fatal(err)
	}
	return func() {
		if err := os.Chdir(origDir); err != nil {
			t.Log(err)
		}
	}
}

func TestUpdateHoggium(t *testing.T) {
	t.Run("on branch pulls successfully", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git branch --show-current", "master\n", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := UpdateHoggium()
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}

		mock.assertCalled(t, "hoggium:git fetch --prune")
		mock.assertCalled(t, "hoggium:git pull")
	})

	t.Run("detached HEAD skips pull", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git branch --show-current", "", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := UpdateHoggium()
		if err != nil {
			t.Fatalf("expected no error on detached HEAD, got: %v", err)
		}

		mock.assertCalled(t, "hoggium:git fetch --prune")
		mock.assertCalled(t, "hoggium:git branch --show-current")
		mock.assertNotCalled(t, "hoggium:git pull")
	})

	t.Run("fetch fails returns error without pulling", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git fetch --prune", "", fmt.Errorf("network error"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := UpdateHoggium()
		if err == nil {
			t.Fatal("expected fetch error")
		}

		mock.assertCalled(t, "hoggium:git fetch --prune")
		mock.assertNotCalled(t, "hoggium:git branch --show-current")
		mock.assertNotCalled(t, "hoggium:git pull")
	})

	t.Run("pull fails returns error", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git branch --show-current", "master\n", nil)
		mock.on("hoggium:git pull", "", fmt.Errorf("merge conflict"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := UpdateHoggium()
		if err == nil {
			t.Fatal("expected pull error")
		}

		mock.assertCalled(t, "hoggium:git fetch --prune")
		mock.assertCalled(t, "hoggium:git pull")
	})

	t.Run("no hoggium dir triggers clone", func(t *testing.T) {
		origDir, _ := os.Getwd()
		tmpDir := t.TempDir()
		if err := os.Chdir(tmpDir); err != nil {
			t.Fatal(err)
		}
		defer func() { _ = os.Chdir(origDir) }()

		mock := newMockRunner()
		mock.on(":git clone --filter=blob:none https://github.com/mbledkowski/hoggium.git hoggium", "", fmt.Errorf("clone failed"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := UpdateHoggium()
		if err == nil {
			t.Fatal("expected clone error")
		}
		mock.assertCalled(t, ":git clone --filter=blob:none https://github.com/mbledkowski/hoggium.git hoggium")
		mock.assertNotCalled(t, "hoggium:git fetch --prune")
	})
}

func TestCheckoutVersion(t *testing.T) {
	t.Run("specific commit SHA", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		sha := "abc123def456abc123def456abc123def456abc1"
		err := CheckoutVersion(sha)
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, fmt.Sprintf("hoggium:git checkout %s", sha))
		mock.assertCalled(t, "hoggium:git submodule update --init --recursive")
	})

	t.Run("submodule failure returns error", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git submodule update --init --recursive", "", fmt.Errorf("fetch failed"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		if err := CheckoutVersion("latest-release"); err == nil {
			t.Fatal("expected submodule error")
		}
	})

	t.Run("checkout failure skips submodules", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		sha := "abc123def456abc123def456abc123def456abc1"
		mock.on("hoggium:git checkout "+sha, "", fmt.Errorf("checkout failed"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		if err := CheckoutVersion(sha); err == nil {
			t.Fatal("expected checkout error")
		}
		mock.assertNotCalled(t, "hoggium:git submodule update --init --recursive")
	})

	t.Run("latest resets to origin branch", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git branch --show-current", "master\n", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest")
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git fetch origin")
		mock.assertCalled(t, "hoggium:git reset --hard origin/master")
	})

	t.Run("latest-release checks out described tag", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git describe --tags --abbrev=0", "v1.43.0\n", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest-release")
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git fetch --tags")
		mock.assertCalled(t, "hoggium:git checkout v1.43.0")
	})

	t.Run("latest-release falls back to rev-list on describe failure", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git describe --tags --abbrev=0", "", fmt.Errorf("no tags"))
		mock.on("hoggium:sh -c git describe --tags $(git rev-list --tags --max-count=1)", "v1.42.0\n", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest-release")
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git checkout v1.42.0")
	})

	t.Run("latest-release returns error when no tags found", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git describe --tags --abbrev=0", "", fmt.Errorf("no tags"))
		mock.on("hoggium:sh -c git describe --tags $(git rev-list --tags --max-count=1)", "", fmt.Errorf("no tags"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest-release")
		if err == nil {
			t.Fatal("expected error when no release tags found")
		}
		mock.assertNotCalled(t, "hoggium:git checkout ")
	})

	t.Run("tag version fetches tags and checks out", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("v1.43.0")
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git fetch --tags")
		mock.assertCalled(t, "hoggium:git checkout v1.43.0")
	})

	t.Run("release- prefix is stripped before checkout", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("release-1.43.0")
		if err != nil {
			t.Fatalf("expected no error, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git fetch --tags")
		mock.assertCalled(t, "hoggium:git checkout 1.43.0")
	})

	t.Run("latest on detached HEAD is a no-op", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git branch --show-current", "", nil)
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest")
		if err != nil {
			t.Fatalf("expected no error on detached HEAD, got: %v", err)
		}
		mock.assertCalled(t, "hoggium:git fetch origin")
		mock.assertNotCalled(t, "hoggium:git reset --hard origin/")
	})

	t.Run("latest returns error when fetch origin fails", func(t *testing.T) {
		cleanupDir := setupHoggiumDir(t)
		defer cleanupDir()

		mock := newMockRunner()
		mock.on("hoggium:git fetch origin", "", fmt.Errorf("network error"))
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest")
		if err == nil {
			t.Fatal("expected fetch error")
		}
		mock.assertNotCalled(t, "hoggium:git branch --show-current")
	})

	t.Run("no hoggium dir returns error", func(t *testing.T) {
		origDir, _ := os.Getwd()
		tmpDir := t.TempDir()
		if err := os.Chdir(tmpDir); err != nil {
			t.Fatal(err)
		}
		defer func() { _ = os.Chdir(origDir) }()

		mock := newMockRunner()
		cleanupMock := setupMock(t, mock)
		defer cleanupMock()

		err := CheckoutVersion("latest")
		if err == nil {
			t.Fatal("expected error when hoggium dir doesn't exist")
		}
	})
}

func TestCheckInstalledOriginRejectsUpstreamCheckout(t *testing.T) {
	err := checkInstalledOrigin("https://github.com/PostHog/posthog.git", "https://github.com/mbledkowski/hoggium.git")
	if err == nil || !strings.Contains(err.Error(), "Existing installations are not upgraded in place") {
		t.Fatalf("expected the legacy-install refusal, got %v", err)
	}
}
