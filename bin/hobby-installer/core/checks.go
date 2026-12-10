package core

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
)

const (
	InstallDir = "hoggium"
	// ComposeProjectName is the fixed Docker Compose project for a Hobby install. It keeps the
	// installer's containers and volumes separate from any other project and makes plain
	// `docker-compose` commands in the install directory reach the same stack.
	ComposeProjectName = "hoggium-hobby"
	legacyInstallMsg   = "Install Hoggium in a new directory. Existing installations are not upgraded in place."
)

func ExistingInstall() bool {
	return DirExists(InstallDir)
}

func RejectLegacyInstall() error {
	if DirExists("posthog") {
		return fmt.Errorf("%s", legacyInstallMsg)
	}
	data, err := os.ReadFile(".env")
	if err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("cannot read .env: %w", err)
	}
	for _, line := range strings.Split(string(data), "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "POSTHOG_SECRET=") {
			return fmt.Errorf("%s", legacyInstallMsg)
		}
	}
	if FileExists("docker-compose.yml") && strings.TrimSpace(ReadEnvValue("COMPOSE_PROJECT_NAME")) == "" {
		return fmt.Errorf("cannot determine the existing Compose project; set COMPOSE_PROJECT_NAME in .env to the project used by this installation before retrying")
	}
	return nil
}

// InstalledComposeProject is the Compose project of the stack in this directory: the
// COMPOSE_PROJECT_NAME recorded in .env, preserved verbatim even when it is not the
// fresh-install default, because changing it would orphan the stack's volumes. A directory
// with no such value defaults to ComposeProjectName.
func InstalledComposeProject() string {
	if value := strings.TrimSpace(ReadEnvValue("COMPOSE_PROJECT_NAME")); value != "" {
		return value
	}
	return ComposeProjectName
}

// PinInstalledComposeProject scrub ambient Compose variables from this process and pin the
// installed project, so every Compose command the installer runs (including the service
// migration check and the final stop/up) targets this install's stack and never a shell
// set up for another project. It only sets this process's environment.
func PinInstalledComposeProject() {
	for _, key := range []string{"COMPOSE_FILE", "COMPOSE_PROFILES", "CADDY_HOST", "CADDY_TLS_BLOCK"} {
		_ = os.Unsetenv(key)
	}
	project := InstalledComposeProject()
	_ = os.Setenv("COMPOSE_PROJECT_NAME", project)
	_ = os.Setenv("HOGGIUM_COMPOSE_PROJECT", project)
}

type CheckStatus int

const (
	CheckPending CheckStatus = iota
	CheckRunning
	CheckPassed
	CheckFailed
	CheckWarning
)

type CheckResult struct {
	Passed  bool
	Warning bool
	Detail  string
	Err     error
}

type Check struct {
	Name string
	Run  func() CheckResult
}

func GetChecks() []Check {
	return []Check{
		{Name: "Docker installed", Run: checkDocker},
		{Name: "Docker Compose available", Run: checkDockerCompose},
		{Name: "Memory (8GB+ recommended)", Run: checkMemory},
		{Name: "Disk space available", Run: checkDiskSpace},
		{Name: "Network connectivity", Run: checkNetwork},
	}
}

func checkDocker() CheckResult {
	logger := GetLogger()
	logger.WriteString("Checking for Docker...\n")

	_, err := exec.LookPath("docker")
	if err != nil {
		logger.WriteString("⚠ Docker not found, will be installed\n")
		return CheckResult{Passed: true, Warning: true, Detail: "not installed, will install"}
	}

	logger.WriteString("$ docker info\n")
	cmd := exec.Command("docker", "info")
	if err := cmd.Run(); err != nil {
		logger.WriteString("⚠ Docker daemon not running\n")
		return CheckResult{Passed: true, Warning: true, Detail: "daemon not running for this user, might need sudo to detect or add current user to `docker` group"}
	}

	logger.WriteString("✓ Docker is running\n")
	return CheckResult{Passed: true, Detail: "Docker is running"}
}

func checkDockerCompose() CheckResult {
	logger := GetLogger()
	logger.WriteString("Checking for Docker Compose...\n")

	_, err := exec.LookPath("docker-compose")
	if err == nil {
		logger.WriteString("✓ docker-compose available\n")
		return CheckResult{Passed: true, Detail: "docker-compose available"}
	}

	logger.WriteString("$ docker compose version\n")
	cmd := exec.Command("docker", "compose", "version")
	if err := cmd.Run(); err == nil {
		logger.WriteString("✓ docker compose available\n")
		return CheckResult{Passed: true, Detail: "docker compose available"}
	}

	logger.WriteString("⚠ Docker Compose not found, will be installed\n")
	return CheckResult{Passed: true, Warning: true, Detail: "not installed, will install"}
}

func checkMemory() CheckResult {
	logger := GetLogger()
	logger.WriteString("Checking system memory...\n")

	scale := int64(1024 * 1024)
	cmd := exec.Command("sh", "-c", "grep MemTotal /proc/meminfo | awk '{print $2}'")
	out, err := cmd.Output()
	logger.Debug("Memory check /proc/meminfo: out=%q, err=%v", strings.TrimSpace(string(out)), err)

	if err != nil || string(out) == "" {
		scale = int64(1024 * 1024 * 1024)
		logger.WriteString("$ sysctl -n hw.memsize\n")
		cmd = exec.Command("sysctl", "-n", "hw.memsize")
		out, err = cmd.Output()
		logger.Debug("Memory check sysctl: out=%q, err=%v", strings.TrimSpace(string(out)), err)

		if err != nil || string(out) == "" {
			logger.WriteString("⚠ Could not check memory\n")
			return CheckResult{Passed: true, Warning: true, Detail: "Could not check memory"}
		}
	}

	memKB, _ := strconv.ParseInt(strings.TrimSpace(string(out)), 10, 64)
	memGB := memKB / scale
	logger.Debug("Memory: raw=%d, scale=%d, GB=%d", memKB, scale, memGB)
	logger.WriteString(fmt.Sprintf("Memory: %dGB\n", memGB))

	if memGB < 8 {
		return CheckResult{Passed: true, Warning: true, Detail: fmt.Sprintf("%dGB (8GB+ recommended)", memGB)}
	}
	return CheckResult{Passed: true, Detail: fmt.Sprintf("%dGB available", memGB)}
}

func checkDiskSpace() CheckResult {
	logger := GetLogger()
	logger.WriteString("$ df -h .\n")

	cmd := exec.Command("df", "-h", ".")
	out, err := cmd.Output()
	if err != nil {
		logger.WriteString("⚠ Could not check disk space\n")
		return CheckResult{Passed: true, Warning: true, Detail: "Could not check disk space"}
	}

	lines := strings.Split(string(out), "\n")
	if len(lines) < 2 {
		return CheckResult{Passed: true, Warning: true, Detail: "Could not parse disk info"}
	}

	fields := strings.Fields(lines[1])
	if len(fields) >= 4 {
		available := fields[3]
		logger.WriteString(fmt.Sprintf("Disk available: %s\n", available))
		return CheckResult{Passed: true, Detail: fmt.Sprintf("%s available", available)}
	}

	return CheckResult{Passed: true, Detail: "OK"}
}

func checkNetwork() CheckResult {
	logger := GetLogger()
	logger.WriteString("$ curl -s https://github.com\n")

	cmd := exec.Command("curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "--connect-timeout", "5", "https://github.com")
	out, err := cmd.Output()
	httpCode := strings.TrimSpace(string(out))
	logger.Debug("Network check: http_code=%q, err=%v", httpCode, err)

	if err != nil || httpCode != "200" {
		logger.WriteString("✗ Cannot reach github.com\n")
		return CheckResult{Passed: false, Err: fmt.Errorf("cannot reach github.com")}
	}
	logger.WriteString("✓ Connected to github.com\n")
	return CheckResult{Passed: true, Detail: "Connected"}
}
