import { db } from "@backend/db/db";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { sourceName } from "./health.team.service";
import { teamUserIds } from "./recipients.team.service";

// Once a day, everything that waits on Kosh's team, in one message: actions
// to decide, sources and jobs that are failing, prices that stopped arriving,
// and held shares Kosh has no price for. Nothing waiting, nothing sent. No amounts and no one's name: shares,
// kinds and counts only.

/** Prices older than this many days, with the market open in between, have stopped arriving. */
const STALE_AFTER_DAYS = 4;
/** Items named per section; the rest are counted. */
const NAMED = 6;

const listed = (names: string[]): string =>
	names.length <= NAMED
		? names.join(", ")
		: `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more`;

const day = (epochOrDate: number | string): string =>
	new Date(epochOrDate).toLocaleDateString("en-IN", {
		day: "numeric",
		month: "short",
		timeZone: "Asia/Kolkata",
	});

interface TeamDigest {
	title: string;
	/** One line per thing waiting. */
	body: string;
	/** How many things wait. */
	count: number;
}

/** Symbols of shares someone holds (bought more than sold) that have no price at all. */
export async function heldWithoutPrices(): Promise<string[]> {
	const live = db.trades.unscope("default").where({ isLive: true });
	const unpriced = await db.instruments
		.where({ slug: null })
		.whereNotExists(db.priceBars, "price_bars.instrumentId", "instruments.id")
		.whereExists(live, "trades.instrumentId", "instruments.id")
		.select("id", "symbolCanonical")
		.order("symbolCanonical");
	if (unpriced.length === 0) return [];
	const net = new Map(
		(
			await live
				.where({ instrumentId: { in: unpriced.map((i) => i.id) } })
				.select("instrumentId", {
					bought: (q) => q.sum("quantity", { filter: { side: "buy" } }),
					sold: (q) => q.sum("quantity", { filter: { side: "sell" } }),
				})
				.group("instrumentId")
		).map((t) => [t.instrumentId, Number(t.bought ?? 0) - Number(t.sold ?? 0)]),
	);
	return unpriced
		.filter((i) => (net.get(i.id) ?? 0) > 0)
		.map((i) => i.symbolCanonical);
}

/** What waits on the team today; null when nothing does. */
export async function buildTeamDigest(
	today: string,
): Promise<TeamDigest | null> {
	const lines: string[] = [];
	let count = 0;

	// 1. Corporate actions only a superadmin can decide (those already in effect).
	const waiting = await db.corporateActions
		.join(db.instruments, "id", "corporate_actions.instrumentId")
		.where({ state: "review", exDate: { lte: today } })
		.select("actionType", { symbol: "instruments.symbolCanonical" })
		.order({ exDate: "DESC" });
	if (waiting.length > 0) {
		count += waiting.length;
		const words = waiting.map(
			(r) => `${r.symbol} ${r.actionType.replace(/_/g, " ")}`,
		);
		lines.push(
			`${waiting.length} corporate ${waiting.length === 1 ? "action" : "actions"} to decide: ${listed(words)}.`,
		);
	}

	// 2. Data sources and scheduled jobs failing now.
	const failing = await db.sourceHealth
		.where({ ok: false })
		.select("source", "failures", "failingSince", "lastError");
	for (const s of failing) {
		count++;
		lines.push(
			`${sourceName(s.source)} failing since ${day(s.failingSince ?? Date.now())} (${s.failures} ${s.failures === 1 ? "try" : "tries"}): ${s.lastError ?? "no detail"}.`,
		);
	}

	// 3. Prices that stopped arriving without any source saying it failed.
	const last = await db.priceBars.where({ source: "nse" }).max("barDate");
	if (last && last < addDays(today, -STALE_AFTER_DAYS)) {
		count++;
		lines.push(`No new NSE prices since ${day(last)}.`);
	}
	// BSE's files are read only while some share is priced from them.
	const bseInUse = await db.instruments
		.where({ priceSource: "bse", trackedSince: { not: null } })
		.exists();
	const lastBse = bseInUse
		? await db.providerPayloads
				.where({ source: "bse_bhavcopy", status: "ok" })
				.order({ key: "DESC" })
				.getOptional("key")
		: undefined;
	if (lastBse && lastBse < addDays(today, -STALE_AFTER_DAYS)) {
		count++;
		lines.push(`No new BSE price file since ${day(lastBse)}.`);
	}

	// 4. Shares someone holds that Kosh has no price for at all (valued at their last trade).
	const unpriced = await heldWithoutPrices();
	if (unpriced.length > 0) {
		count += unpriced.length;
		lines.push(
			`${unpriced.length} held ${unpriced.length === 1 ? "share has" : "shares have"} no price source: ${listed(unpriced)}.`,
		);
	}

	if (count === 0) return null;
	return {
		title: `${count} ${count === 1 ? "thing waits" : "things wait"} for Kosh’s team`,
		body: lines.join("\n"),
		count,
	};
}

/**
 * Send today's list to every superadmin, if anything waits; once a day,
 * however many servers run the job. Returns how many things it listed.
 */
export async function sendTeamDigest(today: string): Promise<number> {
	const digest = await buildTeamDigest(today);
	if (!digest) return 0;
	// Another server sent today's already.
	const claimed = await db.teamDigests
		.createMany([{ day: today, items: digest.count }])
		.onConflictDoNothing()
		.pluck("day");
	if (claimed.length === 0) return 0;
	await notify(await teamUserIds(), "team_digest", {
		title: digest.title,
		body: digest.body,
		path: "/superadmin/actions",
	});
	return digest.count;
}
