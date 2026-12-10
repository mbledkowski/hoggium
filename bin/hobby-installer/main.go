package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/mbledkowski/hoggium/bin/hobby-installer/ci"
	"github.com/mbledkowski/hoggium/bin/hobby-installer/core"
	"github.com/mbledkowski/hoggium/bin/hobby-installer/tui"
)

type config struct {
	ciMode          bool
	version         string
	versionExplicit bool
	domain          string
}

func parseArgs() config {
	ciFlag := flag.Bool("ci", false, "Run in non-interactive CI mode")
	version := flag.String("version", "latest", "Hoggium version to install")
	domain := flag.String("domain", "", "Domain where Hoggium will be accessible")
	flag.Parse()

	versionExplicit := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "version" {
			versionExplicit = true
		}
	})

	return config{
		ciMode:          *ciFlag || isCIEnvironment(),
		version:         *version,
		versionExplicit: versionExplicit,
		domain:          *domain,
	}
}

func isCIEnvironment() bool {
	ciEnvVars := []string{"CI", "GITHUB_ACTIONS", "GITLAB_CI", "JENKINS_URL", "CIRCLECI", "TRAVIS"}
	for _, v := range ciEnvVars {
		if os.Getenv(v) != "" {
			return true
		}
	}
	return false
}

func runCI(cfg config) error {
	domain := cfg.domain
	if domain == "" {
		domain = core.GetExistingDomain()
	}
	if domain == "" {
		return fmt.Errorf("--domain is required in CI mode (or set DOMAIN in .env)")
	}

	return ci.Run(ci.Config{
		Version:         cfg.version,
		VersionExplicit: cfg.versionExplicit,
		Domain:          domain,
	})
}

func runTUI() error {
	return tui.Run()
}

func main() {
	if err := core.RejectLegacyInstall(); err != nil {
		fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
	if err := core.InitLogFile(); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: could not create log file: %v\n", err)
	}
	defer core.CloseLogFile()

	cfg := parseArgs()

	var err error
	if cfg.ciMode {
		err = runCI(cfg)
	} else {
		err = runTUI()
	}

	if err != nil {
		fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
}
