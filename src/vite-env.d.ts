/// <reference types="vite/client" />

/** The app version from package.json, set at build time. */
declare const __APP_VERSION__: string;
/** The packs Weaver ships (packs/), read at build time: knowing their versions doesn't take loading them. */
declare const __BUNDLED_PACKS__: { folder: string; id: string; version: string }[];
