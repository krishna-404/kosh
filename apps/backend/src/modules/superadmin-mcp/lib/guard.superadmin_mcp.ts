import { createHash, timingSafeEqual } from "node:crypto";

/** Who may open the superadmin MCP: the one key. Pure: no database, no network. */

/** The token from `Authorization: Bearer …` or `X-Kosh-Superadmin-Key`. */
export function presentedToken(
	headers: Record<string, string | string[] | undefined>,
): string | null {
	const one = (v: string | string[] | undefined) =>
		Array.isArray(v) ? v[0] : v;
	const bearer = /^Bearer\s+(.+)$/i.exec(one(headers.authorization) ?? "");
	return (
		bearer?.[1]?.trim() || one(headers["x-kosh-superadmin-key"])?.trim() || null
	);
}

/** Constant-time comparison, whatever the lengths. */
export function tokenMatches(given: string | null, expected: string): boolean {
	if (!given) return false;
	const digest = (v: string) => createHash("sha256").update(v).digest();
	return timingSafeEqual(digest(given), digest(expected));
}
