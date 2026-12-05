/// <reference types="vite" />
/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
/// <reference types="vite-plugin-pwa/info" />
/// <reference lib="webworker" />
/// <reference types="vite-plugin-pwa/client" />

interface Window {
  chrome?: unknown;
}
/** When this build was made (ISO), set by vite.config.ts. */
declare const __APP_BUILT_AT__: string;
