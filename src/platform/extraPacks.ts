/**
 * Pack files baked into a build and installed on first start (base64 .zip or .json).
 * Empty by default; vite.portable.config.ts fills it when WEAVER_EXTRA_PACKS is set.
 */
export const EXTRA_PACKS_ID = "";
export const EXTRA_PACKS: { file: string; data: string }[] = [];
