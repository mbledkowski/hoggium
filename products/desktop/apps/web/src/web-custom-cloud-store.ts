import type { CustomCloudStore } from "@hoggium/core/custom-cloud/identifiers";
import { type CustomCloud, normalizeCustomCloud } from "@posthog/shared";

const STORAGE_KEY = "hoggium:custom-cloud";

// Vite bakes these at build time; the browser has no process environment.
const viteEnv =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ??
  {};

function operatorTarget(): CustomCloud | null {
  return normalizeCustomCloud({
    url: viteEnv.HOGGIUM_INSTANCE_URL,
    oauthClientId: viteEnv.HOGGIUM_OAUTH_CLIENT_ID,
    gatewayUrl: viteEnv.HOGGIUM_GATEWAY_URL,
  });
}

/** Instance target for the browser build, saved in this browser's storage. */
export class WebCustomCloudStore implements CustomCloudStore {
  get(): CustomCloud | null {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return operatorTarget();
    try {
      return normalizeCustomCloud(JSON.parse(raw)) ?? operatorTarget();
    } catch {
      return operatorTarget();
    }
  }

  set(target: CustomCloud | null): CustomCloud | null {
    const normalized = normalizeCustomCloud(target);
    if (normalized) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    return normalized;
  }
}
