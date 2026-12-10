import { getCustomCloud } from "@posthog/agent-contracts";

const SAFE_EXTERNAL_URL_SCHEMES: ReadonlySet<string> = new Set([
  "http:",
  "https:",
  "mailto:",
]);

/**
 * Whether a URL is safe to hand to the host's "open externally" capability,
 * which ultimately reaches `shell.openExternal` and dispatches to whatever app
 * the OS has registered for the scheme. Restricting to web and mail schemes
 * stops a tampered or attacker-supplied value from triggering `file:`, `smb:`,
 * `data:`, `javascript:`, `ms-msdt:`, or custom app deep-link schemes.
 */
export function isSafeExternalUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return SAFE_EXTERNAL_URL_SCHEMES.has(parsed.protocol);
}

/**
 * The configured instance's own origin, so links a canvas or agent builds to
 * this deployment open as readily as upstream documentation links.
 */
export function isSafeInstanceUrl(url: string): boolean {
  let parsed: URL;
  let instance: URL;
  try {
    const custom = getCustomCloud();
    if (!custom) return false;
    parsed = new URL(url);
    instance = new URL(custom.url);
  } catch {
    return false;
  }
  if (parsed.origin !== instance.origin) return false;
  if (parsed.protocol === "https:") return true;
  // A local instance is served over plain HTTP on a loopback host.
  return (
    instance.protocol === "http:" &&
    (instance.hostname === "localhost" || instance.hostname === "127.0.0.1")
  );
}

/**
 * Whether a URL from untrusted code (the freeform-canvas sandbox) may be
 * opened externally: absolute https URLs on posthog.com or a subdomain, or on
 * the configured Hoggium instance.
 */
export function isSafePostHogUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (isSafeInstanceUrl(url)) return true;
  return (
    parsed.protocol === "https:" &&
    (parsed.hostname === "posthog.com" ||
      parsed.hostname.endsWith(".posthog.com"))
  );
}

export function isSafeGitHubPullRequestUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    parsed.hostname === "github.com" &&
    !parsed.username &&
    !parsed.password &&
    !parsed.port &&
    !parsed.search &&
    /^\/[a-z0-9-]+\/[a-z0-9_.-]+\/pull\/[1-9]\d*(?:\/(?:files|commits|checks))?\/?$/i.test(
      parsed.pathname,
    )
  );
}
