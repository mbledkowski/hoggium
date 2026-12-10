package core

import (
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"
)

type InstallStatus int

const (
	InstallPending InstallStatus = iota
	InstallRunning
	InstallSuccess
	InstallFailed
	InstallSkipped
)

type InstallResult struct {
	Err    error
	Detail string
}

type InstallConfig struct {
	IsUpgrade       bool
	Version         string
	VersionExplicit bool
	Domain          string
}

type InstallStep struct {
	Name   string
	Run    func(cfg InstallConfig) InstallResult
	Skip   func(cfg InstallConfig) (bool, string)
	Hidden bool
}

func GetInstallSteps() []InstallStep {
	return []InstallStep{
		{
			Name: "Prepare install directory",
			Run: func(cfg InstallConfig) InstallResult {
				if err := RejectLegacyInstall(); err != nil {
					return InstallResult{Err: err}
				}
				PinInstalledComposeProject()
				if err := EnsureGeoIPDir(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "ready"}
			},
		},
		{
			Name: "Setup git",
			Run: func(cfg InstallConfig) InstallResult {
				if err := SetupGit(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "git ready"}
			},
		},
		{
			Name: "Clone/update Hoggium repository",
			Run: func(cfg InstallConfig) InstallResult {
				if DirExists(InstallDir) {
					if err := UpdateHoggium(); err != nil {
						return InstallResult{Err: err}
					}
					return InstallResult{Detail: "updated"}
				}
				if err := CloneHoggium(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "cloned"}
			},
		},
		{
			Name: "Checkout version",
			Run: func(cfg InstallConfig) InstallResult {
				if err := CheckoutVersion(cfg.Version); err != nil {
					return InstallResult{Err: err}
				}
				if err := PullGitLFS(); err != nil {
					return InstallResult{Err: err}
				}
				commit, _ := GetCurrentCommit()
				return InstallResult{Detail: fmt.Sprintf("at %s", commit)}
			},
		},
		{
			Name: "Setup Docker",
			Run: func(cfg InstallConfig) InstallResult {
				detail := "Docker ready"
				if !IsDockerInstalled() {
					if err := InstallDocker(); err != nil {
						return InstallResult{Err: err}
					}
					if err := InstallDockerCompose(); err != nil {
						return InstallResult{Err: err}
					}
					detail = "installed"
				} else if !IsDockerRunning() {
					// Docker installed but not running - try to start it
					if err := StartDockerDaemon(); err != nil {
						return InstallResult{Err: err}
					}
					detail = "daemon started"
				}

				if err := EnsureBuildx(); err != nil {
					return InstallResult{Err: err}
				}

				return InstallResult{Detail: detail}
			},
		},
		{
			Name: "Check existing stack data",
			Run: func(cfg InstallConfig) InstallResult {
				if err := checkServiceMigration(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "this version can take it over"}
			},
		},
		{
			Name: "Generate configuration",
			Run: func(cfg InstallConfig) InstallResult {
				if FileExists(".env") {
					if err := FixEnvQuoting(); err != nil {
						GetLogger().WriteString(fmt.Sprintf("Warning: could not fix .env quoting: %v\n", err))
					}
					if err := UpdateEnvForUpgradeWithOptions(UpgradeEnvOptions{
						Version:         cfg.Version,
						VersionExplicit: cfg.VersionExplicit,
					}); err != nil {
						return InstallResult{Err: err}
					}
					return InstallResult{Detail: "updated"}
				}
				config, err := NewEnvConfig(cfg.Domain, cfg.Version)
				if err != nil {
					return InstallResult{Err: err}
				}
				if err := config.WriteEnvFile(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "created .env"}
			},
		},
		{
			Name: "Copy instance settings to .env",
			Skip: func(cfg InstallConfig) (bool, string) {
				if !cfg.IsUpgrade {
					return true, "new install"
				}
				return !FileExists("docker-compose.yml"), "no existing stack"
			},
			Run: func(cfg InstallConfig) InstallResult {
				copied, err := CopyInstanceSettingsToEnv()
				if err != nil {
					return InstallResult{Err: fmt.Errorf("%w. If the database could not be read, start the old stack and run the upgrade again", err)}
				}
				return InstallResult{Detail: fmt.Sprintf("copied %d", len(copied))}
			},
		},
		{
			Name: "Prepare GeoIP directory",
			Run: func(cfg InstallConfig) InstallResult {
				if GeoIPExists() {
					return InstallResult{Detail: "database present"}
				}
				return InstallResult{Detail: "optional, no database"}
			},
		},
		{
			Name: "Create startup scripts",
			Run: func(cfg InstallConfig) InstallResult {
				if err := CreateComposeScripts(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "created"}
			},
		},
		{
			Name: "Copy Docker Compose files",
			Run: func(cfg InstallConfig) InstallResult {
				if err := CopyComposeFiles(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "copied"}
			},
		},
		{
			Name: "Pull service Docker images",
			Run: func(cfg InstallConfig) InstallResult {
				if err := DockerComposePull(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "service images pulled"}
			},
		},
		{
			// Runs before the stack is stopped, so the build time does not add to the downtime.
			Name: "Build application Docker images",
			Run: func(cfg InstallConfig) InstallResult {
				if err := DockerComposeBuild(); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "application images built"}
			},
		},
		{
			Name: "Start Hoggium stack",
			Run: func(cfg InstallConfig) InstallResult {
				_ = DockerComposeStop()
				if err := DockerComposeUpWithRetry(3); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "started"}
			},
		},
		{
			Name: "Wait for Hoggium to be ready",
			Run: func(cfg InstallConfig) InstallResult {
				if err := WaitForHealth(45 * time.Minute); err != nil {
					return InstallResult{Err: err}
				}
				return InstallResult{Detail: "Hoggium is up!"}
			},
		},
	}
}

// checkServiceMigration refuses a version whose Compose files cannot take over the data of the
// stack in this directory: Apache Kafka cannot read a Redpanda data directory, and dropping the
// Elasticsearch service leaves its Temporal visibility index behind. The rule lives in the
// repository, so that bin/deploy-hobby and bin/upgrade-hobby apply the same one.
func checkServiceMigration() error {
	PinInstalledComposeProject()
	composeFiles := []string{InstallDir + "/docker-compose.base.yml", InstallDir + "/docker-compose.hobby.yml"}
	helper := InstallDir + "/bin/helpers/check-hobby-service-migration.sh"
	if FileExists(helper) {
		// The helper prints the reason of a refusal to stdout, one sentence per line.
		out, err := runCmd("bash", append([]string{helper}, composeFiles...)...)
		if err == nil {
			return nil
		}
		if reason := strings.Join(strings.Fields(out), " "); reason != "" {
			return errors.New(reason)
		}
		return err
	}

	if !FileExists("docker-compose.yml") {
		return errors.New("the selected version has no service migration check; choose a version with the check before installing")
	}
	var compose strings.Builder
	for _, file := range composeFiles {
		data, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		compose.Write(data)
		compose.WriteByte('\n')
	}
	removesElasticsearch := !regexp.MustCompile(`(?m)^[[:space:]]{4}elasticsearch:`).MatchString(compose.String())
	if strings.Contains(compose.String(), "apache/kafka") || removesElasticsearch {
		return errors.New("🛑 The version being installed replaces Redpanda with Apache Kafka or removes Elasticsearch, but it has no check that it can take over the data of the stack in this directory. No containers or volumes were stopped or removed, and no Compose file was replaced.")
	}
	return nil
}
