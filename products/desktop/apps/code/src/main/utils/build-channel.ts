const TEST_CHANNEL = "test";

function buildChannel(): string | undefined {
  return (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env?.VITE_POSTHOG_BUILD_CHANNEL;
}

export function isTestChannelBuild(): boolean {
  return buildChannel() === TEST_CHANNEL;
}

// Every build, release included, holds one operator-supplied instance target:
// a Hoggium install has no hosted default to fall back to.
export function isCustomCloudBuild(): boolean {
  return true;
}
