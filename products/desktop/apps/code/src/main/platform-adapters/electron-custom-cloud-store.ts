import type { CustomCloudStore } from "@hoggium/core/custom-cloud/identifiers";
import {
  type CustomCloud,
  configureCustomCloud,
  normalizeCustomCloud,
} from "@posthog/shared";
import { settingsStore } from "../services/settingsStore";
import { getOperatorInstanceTarget } from "../utils/operator-instance";

export class ElectronCustomCloudStore implements CustomCloudStore {
  constructor() {
    configureCustomCloud(this.get());
  }

  get(): CustomCloud | null {
    const saved = normalizeCustomCloud({
      url: settingsStore.get("customCloudUrl"),
      oauthClientId: settingsStore.get("customCloudOauthClientId"),
      gatewayUrl: settingsStore.get("customCloudGatewayUrl"),
    });
    return saved ?? getOperatorInstanceTarget();
  }

  set(target: CustomCloud | null): CustomCloud | null {
    const normalized = normalizeCustomCloud(target);
    settingsStore.set("customCloudUrl", normalized?.url ?? "");
    settingsStore.set(
      "customCloudOauthClientId",
      normalized?.oauthClientId ?? "",
    );
    settingsStore.set("customCloudGatewayUrl", normalized?.gatewayUrl ?? "");
    configureCustomCloud(normalized);
    return normalized;
  }
}
