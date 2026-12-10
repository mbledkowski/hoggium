/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  readonly VITE_POSTHOG_CUSTOM_CLOUD_BUILD?: string;

  // Hoggium Analytics
  readonly VITE_POSTHOG_API_KEY?: string;
  readonly VITE_POSTHOG_API_HOST?: string;
  readonly VITE_POSTHOG_UI_HOST?: string;

  // Hoggium operator configuration
  readonly HOGGIUM_DOWNLOAD_URL?: string;
  readonly HOGGIUM_GITHUB_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  readonly __posthogDevFlags?: {
    readonly devMode: boolean;
  };
}
