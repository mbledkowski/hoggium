import { type CustomCloud, normalizeCustomCloud } from "@posthog/shared";

type InstanceEnvKey =
  | "HOGGIUM_INSTANCE_URL"
  | "HOGGIUM_OAUTH_CLIENT_ID"
  | "HOGGIUM_GATEWAY_URL";

// The main-process tsconfig has no `import.meta.env` type, and only electron-vite
// defines these keys; the cast names the shape it injects.
const viteEnv =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ??
  {};

// electron-vite bakes these at build time for packaged installs, where the
// process environment carries no operator configuration.
function bakedEnv(key: InstanceEnvKey): string | undefined {
  return process.env[key] || viteEnv[key] || undefined;
}

/**
 * The instance target an operator configured at build or launch time. Settings
 * saved in the app take precedence; this is the fallback for managed installs
 * that ship already pointed at one Hoggium instance.
 */
export function getOperatorInstanceTarget(): CustomCloud | null {
  return normalizeCustomCloud({
    url: bakedEnv("HOGGIUM_INSTANCE_URL"),
    oauthClientId: bakedEnv("HOGGIUM_OAUTH_CLIENT_ID"),
    gatewayUrl: bakedEnv("HOGGIUM_GATEWAY_URL"),
  });
}
