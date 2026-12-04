package core

import (
	"bufio"
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"
)

// Secrets that each get their own random value. A leak of a service-to-service secret from
// one container cannot yield POSTHOG_SECRET, which is Django's SECRET_KEY. The object storage
// keys sign requests that Caddy forwards from the internet to objectstorage, so every install
// needs keys of its own.
var dedicatedSecretKeys = []string{
	"INTERNAL_REQUEST_TOKEN",
	"BROWSERLESS_SECRET",
	"RECORDING_API_JWT_SECRET",
	"OBJECT_STORAGE_ACCESS_KEY_ID",
	"OBJECT_STORAGE_SECRET_ACCESS_KEY",
}

// The shared object storage keys from the public compose file. An .env edited by hand can
// still hold them, so an upgrade replaces them like a missing key.
var sharedObjectStorageValues = map[string]string{
	"OBJECT_STORAGE_ACCESS_KEY_ID":     "object_storage_root_user",
	"OBJECT_STORAGE_SECRET_ACCESS_KEY": "object_storage_root_password",
}

const (
	DefaultAppRegistry  = "hoggium-local/app"
	DefaultNodeRegistry = "hoggium-local/node"
)

var legacyAppRegistries = map[string]bool{
	"posthog/posthog":           true,
	"docker.io/posthog/posthog": true,
	"ghcr.io/posthog/posthog":   true,
}

var legacyNodeRegistries = map[string]bool{
	"ghcr.io/posthog/posthog-node": true,
}

func IsLegacyAppRegistry(value string) bool {
	return legacyAppRegistries[strings.ToLower(strings.TrimSpace(value))]
}

func IsLegacyNodeRegistry(value string) bool {
	return legacyNodeRegistries[strings.ToLower(strings.TrimSpace(value))]
}

func effectiveEnvValue(key string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return strings.TrimSpace(ReadEnvValue(key))
}

func IsAppMirrored() bool {
	reg := effectiveEnvValue("REGISTRY_URL")
	return reg != "" && reg != DefaultAppRegistry
}

func IsNodeMirrored() bool {
	reg := effectiveEnvValue("NODE_IMAGES_REGISTRY_URL")
	return reg != "" && reg != DefaultNodeRegistry
}

func composePathSeparator() string {
	if sep := ReadEnvValue("COMPOSE_PATH_SEPARATOR"); sep != "" {
		return sep
	}
	return ":"
}

func EffectiveComposeFilesFor(appMirrored, nodeMirrored bool) []string {
	sep := composePathSeparator()
	rawExisting := strings.TrimSpace(ReadEnvValue("COMPOSE_FILE"))
	managed := map[string]bool{
		"docker-compose.yml":             true,
		"docker-compose.mirror-app.yml":  true,
		"docker-compose.mirror-node.yml": true,
	}
	seen := map[string]bool{}
	var extras []string
	if rawExisting != "" {
		for _, part := range strings.Split(rawExisting, sep) {
			entry := strings.TrimSpace(part)
			if entry == "" || managed[entry] || seen[entry] {
				continue
			}
			seen[entry] = true
			extras = append(extras, entry)
		}
	} else if (appMirrored || nodeMirrored) && FileExists("docker-compose.override.yml") {
		extras = append(extras, "docker-compose.override.yml")
	}

	files := []string{"docker-compose.yml"}
	if appMirrored {
		files = append(files, "docker-compose.mirror-app.yml")
	}
	if nodeMirrored {
		files = append(files, "docker-compose.mirror-node.yml")
	}
	files = append(files, extras...)
	return files
}

func EffectiveComposeFiles() []string {
	return EffectiveComposeFilesFor(IsAppMirrored(), IsNodeMirrored())
}

func syncComposeFileEnvFor(appMirrored, nodeMirrored bool) error {
	files := EffectiveComposeFilesFor(appMirrored, nodeMirrored)
	if len(files) > 1 {
		return UpdateEnvValue("COMPOSE_FILE", strings.Join(files, composePathSeparator()))
	}
	if envHasKey("COMPOSE_FILE") {
		return RemoveEnvKey("COMPOSE_FILE")
	}
	return nil
}

func SyncComposeFileEnv() error {
	return syncComposeFileEnvFor(IsAppMirrored(), IsNodeMirrored())
}
type EnvConfig struct {
	PosthogSecret         string
	DedicatedSecrets      map[string]string
	EncryptionSaltKeys    string
	CdpSealedStateKeys    string
	Domain                string
	TLSBlock              string
	RegistryURL           string
	NodeImagesRegistryURL string
	PosthogAppTag         string
	PosthogNodeTag        string
	SessionRecordingDate  string
}
func NewEnvConfig(domain, version string) (*EnvConfig, error) {
	secret, err := GenerateSecret()
	if err != nil {
		return nil, fmt.Errorf("failed to generate secret: %w", err)
	}

	dedicatedSecrets := make(map[string]string, len(dedicatedSecretKeys))
	for _, key := range dedicatedSecretKeys {
		value, err := GenerateSecret()
		if err != nil {
			return nil, fmt.Errorf("failed to generate %s: %w", key, err)
		}
		dedicatedSecrets[key] = value
	}

	encryptionKey, err := GenerateEncryptionKey()
	if err != nil {
		return nil, fmt.Errorf("failed to generate encryption key: %w", err)
	}

	sealKey, err := GenerateSealKey()
	if err != nil {
		return nil, fmt.Errorf("failed to generate CDP seal key: %w", err)
	}

	registryURL := strings.TrimSpace(os.Getenv("REGISTRY_URL"))
	if registryURL == "" {
		registryURL = DefaultAppRegistry
	}

	nodeRegistryURL := strings.TrimSpace(os.Getenv("NODE_IMAGES_REGISTRY_URL"))

	tlsBlock := os.Getenv("TLS_BLOCK")

	appTag := strings.TrimSpace(version)
	if appTag == "" {
		if registryURL != DefaultAppRegistry {
			appTag = "latest"
		} else {
			appTag = "local"
		}
	}

	nodeTag := strings.TrimSpace(os.Getenv("POSTHOG_NODE_TAG"))
	if nodeTag == "" {
		if nodeRegistryURL != "" && nodeRegistryURL != DefaultNodeRegistry {
			nodeTag = "latest"
		} else {
			nodeTag = "local"
		}
	}

	return &EnvConfig{
		PosthogSecret:         secret,
		DedicatedSecrets:      dedicatedSecrets,
		EncryptionSaltKeys:    encryptionKey,
		CdpSealedStateKeys:    sealKey,
		Domain:                domain,
		TLSBlock:              tlsBlock,
		RegistryURL:           registryURL,
		NodeImagesRegistryURL: nodeRegistryURL,
		PosthogAppTag:         appTag,
		PosthogNodeTag:        nodeTag,
		SessionRecordingDate:  time.Now().Format(time.RFC3339),
	}, nil
}

func (c *EnvConfig) WriteEnvFile() error {
	content := fmt.Sprintf(`POSTHOG_SECRET=%s
ENCRYPTION_SALT_KEYS=%s
DOMAIN=%s
TLS_BLOCK=%s
REGISTRY_URL=%s
CADDY_TLS_BLOCK=%s
CADDY_HOST="%s, http://, https://"
POSTHOG_APP_TAG=%s
POSTHOG_NODE_TAG=%s
SESSION_RECORDING_V2_METADATA_SWITCHOVER=%s
`,
		c.PosthogSecret,
		c.EncryptionSaltKeys,
		c.Domain,
		c.TLSBlock,
		c.RegistryURL,
		c.TLSBlock,
		c.Domain,
		c.PosthogAppTag,
		c.PosthogNodeTag,
		c.SessionRecordingDate,
	)
	if c.NodeImagesRegistryURL != "" {
		content += fmt.Sprintf("NODE_IMAGES_REGISTRY_URL=%s\n", c.NodeImagesRegistryURL)
	}
	composeFiles := EffectiveComposeFilesFor(
		c.RegistryURL != "" && c.RegistryURL != DefaultAppRegistry,
		c.NodeImagesRegistryURL != "" && c.NodeImagesRegistryURL != DefaultNodeRegistry,
	)
	if len(composeFiles) > 1 {
		content += fmt.Sprintf("COMPOSE_FILE=%s\n", strings.Join(composeFiles, ":"))
	}
	for _, key := range dedicatedSecretKeys {
		content += fmt.Sprintf("%s=%s\n", key, c.DedicatedSecrets[key])
	}
	content += fmt.Sprintf("CDP_SEALED_STATE_KEYS=%s\n", c.CdpSealedStateKeys)

	return os.WriteFile(".env", []byte(content), 0600)
}

func LoadExistingEnv() map[string]string {
	values := make(map[string]string)
	keys := []string{
		"POSTHOG_SECRET",
		"ENCRYPTION_SALT_KEYS",
		"CDP_SEALED_STATE_KEYS",
		"DOMAIN",
		"TLS_BLOCK",
		"CADDY_HOST",
		"CADDY_TLS_BLOCK",
		"REGISTRY_URL",
		"NODE_IMAGES_REGISTRY_URL",
		"POSTHOG_APP_TAG",
		"POSTHOG_NODE_TAG",
		"SESSION_RECORDING_V2_METADATA_SWITCHOVER",
		"SESSION_RECORDING_STORAGE_MIGRATED_TO_SEAWEEDFS",
		"OBJECT_STORAGE_MINIO_REMOVED",
	}

	keys = append(keys, dedicatedSecretKeys...)

	for _, key := range keys {
		if val := ReadEnvValue(key); val != "" {
			values[key] = val
		}
	}

	return values
}

func UpdateEnvValue(key, value string) error {
	data, err := os.ReadFile(".env")
	if err != nil {
		return err
	}
	lines := strings.Split(string(data), "\n")
	prefix := key + "="
	found := false
	for i, line := range lines {
		if strings.HasPrefix(line, prefix) {
			lines[i] = prefix + value
			found = true
		}
	}
	if !found {
		if len(lines) > 0 && lines[len(lines)-1] == "" {
			lines = lines[:len(lines)-1]
		}
		lines = append(lines, prefix+value)
	}
	updated := strings.Join(lines, "\n")
	if !strings.HasSuffix(updated, "\n") {
		updated += "\n"
	}
	return os.WriteFile(".env", []byte(updated), 0600)
}

func RemoveEnvKey(key string) error {
	data, err := os.ReadFile(".env")
	if err != nil {
		return err
	}
	lines := strings.Split(string(data), "\n")
	prefix := key + "="
	kept := make([]string, 0, len(lines))
	for _, line := range lines {
		if strings.HasPrefix(line, prefix) {
			continue
		}
		kept = append(kept, line)
	}
	updated := strings.Join(kept, "\n")
	if updated != "" && !strings.HasSuffix(updated, "\n") {
		updated += "\n"
	}
	return os.WriteFile(".env", []byte(updated), 0600)
}

type UpgradeEnvOptions struct {
	Version         string
	VersionExplicit bool
}

func UpdateEnvForUpgrade(version string) error {
	return UpdateEnvForUpgradeWithOptions(UpgradeEnvOptions{
		Version:         version,
		VersionExplicit: strings.TrimSpace(version) != "",
	})
}

func UpdateEnvForUpgradeWithOptions(opts UpgradeEnvOptions) error {
	// bin/deploy-hobby wrote .env world-readable before it restricted the file itself, and
	// os.WriteFile keeps the mode of a file that exists. Restrict it before adding secrets.
	if err := os.Chmod(".env", 0600); err != nil {
		return fmt.Errorf("failed to restrict .env to its owner: %w", err)
	}

	existing := LoadExistingEnv()
	appRegistry := existing["REGISTRY_URL"]
	if IsLegacyAppRegistry(appRegistry) {
		if err := UpdateEnvValue("REGISTRY_URL", DefaultAppRegistry); err != nil {
			return err
		}
		appRegistry = DefaultAppRegistry
	}
	nodeRegistry := existing["NODE_IMAGES_REGISTRY_URL"]
	if IsLegacyNodeRegistry(nodeRegistry) {
		if err := UpdateEnvValue("NODE_IMAGES_REGISTRY_URL", DefaultNodeRegistry); err != nil {
			return err
		}
		nodeRegistry = DefaultNodeRegistry
	}

	// Both are Fernet keys, which must be exactly 32 characters, so neither uses GenerateSecret.
	for key, generate := range map[string]func() (string, error){
		"ENCRYPTION_SALT_KEYS":  GenerateEncryptionKey,
		"CDP_SEALED_STATE_KEYS": GenerateSealKey,
	} {
		if existing[key] != "" {
			continue
		}
		value, err := generate()
		if err != nil {
			return err
		}
		if err := AppendToEnv(key, value); err != nil {
			return err
		}
	}

	for _, key := range dedicatedSecretKeys {
		if current := existing[key]; current != "" && current != sharedObjectStorageValues[key] {
			continue
		}
		value, err := GenerateSecret()
		if err != nil {
			return err
		}
		if err := UpdateEnvValue(key, value); err != nil {
			return err
		}
	}

	if existing["SESSION_RECORDING_V2_METADATA_SWITCHOVER"] == "" {
		if err := AppendToEnv("SESSION_RECORDING_V2_METADATA_SWITCHOVER", time.Now().Format(time.RFC3339)); err != nil {
			return err
		}
	}

	// Compose fills the proxy Caddyfile from .env, so older installs without these keys serve http://localhost:8000.
	if existing["CADDY_HOST"] == "" && existing["DOMAIN"] != "" {
		if err := UpdateEnvValue("CADDY_HOST", fmt.Sprintf(`"%s, http://, https://"`, existing["DOMAIN"])); err != nil {
			return err
		}
	}

	if existing["CADDY_TLS_BLOCK"] == "" && existing["TLS_BLOCK"] != "" {
		if err := UpdateEnvValue("CADDY_TLS_BLOCK", fmt.Sprintf(`"%s"`, existing["TLS_BLOCK"])); err != nil {
			return err
		}
	}

	// Batch exports are off unless .env turns them on. The old stack is still up here, so an
	// install keeps them on unless its database shows that it has none.
	if !envHasKey("BATCH_EXPORTS_ENABLED") && keepBatchExportsEnabled(countBatchExports()) {
		if err := AppendToEnv("BATCH_EXPORTS_ENABLED", "true"); err != nil {
			return err
		}
	}

	appMirrored := appRegistry != "" && appRegistry != DefaultAppRegistry
	explicitAppTag := ""
	if opts.VersionExplicit {
		explicitAppTag = strings.TrimSpace(opts.Version)
	}
	if explicitAppTag == "" {
		explicitAppTag = strings.TrimSpace(os.Getenv("POSTHOG_APP_TAG"))
	}
	existingAppTag := existing["POSTHOG_APP_TAG"]
	if explicitAppTag != "" {
		if err := UpdateEnvValue("POSTHOG_APP_TAG", explicitAppTag); err != nil {
			return err
		}
	} else if existingAppTag == "" || (appMirrored && existingAppTag == "local") {
		fallbackAppTag := "local"
		if appMirrored {
			fallbackAppTag = "latest"
		}
		if err := UpdateEnvValue("POSTHOG_APP_TAG", fallbackAppTag); err != nil {
			return err
		}
	}

	nodeMirrored := nodeRegistry != "" && nodeRegistry != DefaultNodeRegistry
	explicitNodeTag := strings.TrimSpace(os.Getenv("POSTHOG_NODE_TAG"))
	existingNodeTag := existing["POSTHOG_NODE_TAG"]
	if explicitNodeTag != "" {
		if err := UpdateEnvValue("POSTHOG_NODE_TAG", explicitNodeTag); err != nil {
			return err
		}
	} else if nodeMirrored && (existingNodeTag == "" || existingNodeTag == "local") {
		if err := UpdateEnvValue("POSTHOG_NODE_TAG", "latest"); err != nil {
			return err
		}
	}

	if err := syncComposeFileEnvFor(appMirrored, nodeMirrored); err != nil {
		return err
	}

	return nil
}

func envHasKey(key string) bool {
	data, err := os.ReadFile(".env")
	if err != nil {
		return false
	}
	for _, line := range strings.Split(string(data), "\n") {
		if strings.HasPrefix(line, key+"=") {
			return true
		}
	}
	return false
}

func countBatchExports() (string, error) {
	cmd, args := GetDockerComposeCommand()
	fullArgs := buildComposeArgs(args, composeFileArgsExisting(), "exec", "-T", "db", "psql", "-U", "posthog", "-d", "posthog", "-tAc",
		"SELECT count(*) FROM posthog_batchexport WHERE deleted IS NOT TRUE")
	return RunCommand(cmd, fullArgs...)
}

// A count that cannot be read keeps batch exports on, so that a stopped database never turns
// off an export that is running.
func keepBatchExportsEnabled(count string, err error) bool {
	return err != nil || strings.TrimSpace(count) != "0"
}

func FixEnvQuoting() error {
	data, err := os.ReadFile(".env")
	if err != nil {
		return nil
	}

	var result strings.Builder
	scanner := bufio.NewScanner(strings.NewReader(string(data)))

	for scanner.Scan() {
		line := scanner.Text()

		if strings.TrimSpace(line) == "" || strings.HasPrefix(strings.TrimSpace(line), "#") {
			result.WriteString(line)
			result.WriteString("\n")
			continue
		}

		idx := strings.Index(line, "=")
		if idx == -1 {
			result.WriteString(line)
			result.WriteString("\n")
			continue
		}

		key := strings.TrimSpace(line[:idx])
		value := strings.TrimSpace(line[idx+1:])

		if (strings.HasPrefix(value, "\"") && strings.HasSuffix(value, "\"")) ||
			(strings.HasPrefix(value, "'") && strings.HasSuffix(value, "'")) {
			result.WriteString(line)
			result.WriteString("\n")
			continue
		}

		needsQuote := strings.ContainsAny(value, " ,") || strings.Contains(value, "://")
		if needsQuote {
			value = strings.ReplaceAll(value, "\"", "\\\"")
			fmt.Fprintf(&result, "%s=\"%s\"\n", key, value)
		} else {
			result.WriteString(line)
			result.WriteString("\n")
		}
	}

	return os.WriteFile(".env", []byte(result.String()), 0600)
}

func ValidateEnvForUpgrade() error {
	required := []string{"POSTHOG_SECRET", "DOMAIN"}
	for _, key := range required {
		if ReadEnvValue(key) == "" {
			return fmt.Errorf("missing required env var: %s", key)
		}
	}

	encKey := ReadEnvValue("ENCRYPTION_SALT_KEYS")
	if encKey != "" {
		if !regexp.MustCompile(`^[A-Za-z0-9_-]{32}$`).MatchString(encKey) {
			return fmt.Errorf("ENCRYPTION_SALT_KEYS is not in correct format")
		}
	}

	return nil
}

func GetExistingDomain() string {
	return ReadEnvValue("DOMAIN")
}
