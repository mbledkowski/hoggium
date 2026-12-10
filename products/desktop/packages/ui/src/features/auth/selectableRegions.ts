import { type CloudRegion, describeRegion, getCustomCloud } from "@posthog/shared";

/**
 * Hoggium connects to one operator-owned instance. A development build can also
 * point at a local Django server. No hosted regions are offered.
 */
export function getSelectableRegions(
  includeDevRegion: boolean,
  includeCustomRegion = false,
): CloudRegion[] {
  return [
    ...(includeCustomRegion ? (["custom"] as CloudRegion[]) : []),
    ...(includeDevRegion ? (["dev"] as CloudRegion[]) : []),
  ];
}

export function getDefaultRegion(
  includeDevRegion: boolean,
  includeCustomRegion = false,
): CloudRegion {
  if (includeCustomRegion && getCustomCloud()) return "custom";
  if (includeDevRegion) return "dev";
  return "custom";
}

export interface ConnectionDisplay {
  flag: string;
  label: string;
  hint: string;
}

/** Labels the connection target without naming a hosted Hoggium region. */
export function describeConnection(region: CloudRegion): ConnectionDisplay {
  if (region === "custom") {
    const custom = getCustomCloud();
    return {
      flag: "🏠",
      label: "Hoggium instance",
      hint: custom ? new URL(custom.url).host : "not configured",
    };
  }
  if (region === "dev") {
    return { flag: "🛠️", label: "Local instance", hint: "localhost:8010" };
  }
  return describeRegion(region);
}
