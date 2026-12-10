import { browserTabsStore } from "@hoggium/core/browser-tabs/browserTabsStore";
import { createSelectors } from "@hoggium/ui/hooks/createSelectors";

const tabs = createSelectors(browserTabsStore);

/** Single store-selector: the live tab/window snapshot mirrored from main. */
export function useTabsSnapshot() {
  return tabs.use.snapshot();
}
