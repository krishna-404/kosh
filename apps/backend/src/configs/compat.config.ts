import type { CompatShim } from "@connected-repo/zod-schemas/device/app_build";

/**
 * What the server keeps only for app builds still installed that need it,
 * each with its last day (ported from MyPropInfo). `compat.config.test.ts`
 * fails the day after, so it cannot be forgotten: remove the shim (every file
 * in `where`) and raise `MINIMUM_APP_BUILD` to its `minimumBuildAfter` in the
 * same commit, so a build that still reads it is told to update (426,
 * `UPDATE_REQUIRED`) instead of breaking. Add an entry whenever a rename or
 * removal in an output would break a build already out there.
 */
export const COMPAT_SHIMS: readonly CompatShim[] = [];

/**
 * The oldest build the user app still serves (the time it names in
 * `x-app-build`: when the frontend was built); `null` serves every build.
 * Raise it when a shim above is removed, to that shim's `minimumBuildAfter`,
 * or when a rename too wide for a shim lands, to that commit's time.
 *
 * Set to 1f80dfb (devices, installs, updates), the first build that names
 * itself. Builds from before it send no `x-app-build` and are never refused.
 */
export const MINIMUM_APP_BUILD: string | null = "2026-12-05T15:54:50Z";
