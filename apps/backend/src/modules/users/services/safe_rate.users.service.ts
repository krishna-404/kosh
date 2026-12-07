import { db } from "@backend/db/db";
import { getRequestContext } from "@backend/lib/request-context";
import {
	DEFAULT_SAFE_RATE,
	type SafeRateState,
} from "@connected-repo/zod-schemas/users/safe_rate.zod";

// The rate a person's Sharpe and Sortino measure against: theirs, else 6.5%.

/** The rate this person has set, and whether they set it. */
export async function safeRateState(userId: string): Promise<SafeRateState> {
	const row = await db.users.findOptional(userId).select("safeRate");
	const chosen = row?.safeRate ?? null;
	return chosen === null
		? { rate: DEFAULT_SAFE_RATE, chosen: false }
		: { rate: Number(chosen), chosen: true };
}

/** Measure against `rate` from now on; null goes back to the default. */
export async function setSafeRate(
	userId: string,
	rate: number | null,
): Promise<SafeRateState> {
	await db.users
		.find(userId)
		.update({ safeRate: rate === null ? null : rate.toFixed(4) });
	return safeRateState(userId);
}

/** The caller's rate, for the figures this request works out. */
export async function callersSafeRate(): Promise<number> {
	const userId = getRequestContext()?.userId;
	return userId ? (await safeRateState(userId)).rate : DEFAULT_SAFE_RATE;
}
