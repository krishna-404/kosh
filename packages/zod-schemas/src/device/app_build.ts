/**
 * Which builds of the app the server still serves (ported from MyPropInfo,
 * where an installed app kept a build from before a rename and could not open a screen).
 *
 * Every request from the app names its build by the time of the commit it was made from
 * (`APP_BUILD_HEADER`, an ISO time). The server keeps a minimum; a build made before it is told
 * to update (426) and the app takes the new version. A request with no build named (an app
 * from before this rule, a connected app, a script) is never refused: it could not act on it.
 */
export const APP_BUILD_HEADER = "x-app-build";

/** The code the server answers an out-of-date build with, and the app listens for. */
export const UPDATE_REQUIRED = "UPDATE_REQUIRED";

/** Whether a build is older than the minimum. Anything unreadable, on either side, is not refused. */
export function isBuildTooOld(builtAt: string | null | undefined, minimum: string | null | undefined): boolean {
	if (!builtAt || !minimum) return false;
	const built = Date.parse(builtAt);
	const floor = Date.parse(minimum);
	if (Number.isNaN(built) || Number.isNaN(floor)) return false;
	return built < floor;
}

/**
 * A key or path the server keeps only for builds still out there that need it. Each has a date
 * after which it goes; removing it raises the minimum build to `minimumBuildAfter`, so a build
 * that still reads it is told to update instead of breaking.
 */
export type CompatShim = {
	/** What is kept, in a few words. */
	what: string;
	/** Why, and since when. */
	why: string;
	/** Where it lives, so removal is one search away. */
	where: readonly string[];
	/** The last day it is kept (YYYY-MM-DD, India). */
	removeAfter: string;
	/** The first build that no longer needs it (commit time, ISO); the minimum once it is removed. */
	minimumBuildAfter: string;
};

/** The shims whose date has passed: each should be removed and the minimum build raised. */
export function overdueShims(shims: readonly CompatShim[], now: number): CompatShim[] {
	return shims.filter((shim) => Date.parse(`${shim.removeAfter}T23:59:59+05:30`) < now);
}
