import { db } from "@backend/db/db";
import { isinsOf } from "@backend/modules/instruments/services/isin.instruments.service";
import { BSE, NSE } from "@backend/modules/market-data/lib/bhavcopy.market";
import { fromDayFile } from "@backend/modules/market-data/services/exchange_prices.market.service";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import {
	newCompanyNotice,
	oldCompanyNotice,
	type SchemeNotice,
} from "@connected-repo/corporate-actions/schemes";
import { swapTerms } from "@connected-repo/corporate-actions/swap";
import { ratioVerdict } from "@connected-repo/corporate-actions/verify";
import type {
	ActionState,
	Confirmation,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { filingsAt, lastTradeOf } from "./filings.corporate_actions.service";
import { countsOf } from "./swaps.corporate_actions.service";

// A merger read from someone's holdings (`swaps`: one company's shares gone,
// another's in their place, neither by a trade) counts without a reviewer
// when NSE's notice of the scheme falls when the old share stopped trading —
// its record date or suspension for it, or the new company's allotment under
// it, naming the old company. That is the corporate action and a broker's
// record of it done: the two
// voices ADR-025 asks for. The ratio comes from the account's counts, and
// only when they fit one ratio alone (a few shares fit many). The two shares'
// closes on the old one's last day never set it; they only hold a merger back
// for a reviewer when they clearly disagree: paired with the wrong company,
// or the old share worth more than its new shares — something else was paid
// on top, which no count shows. Without NSE's notice it waits.

interface Swap {
	instrumentId: string;
	counterpartInstrumentId: string | null;
	exDate: string;
	quantityFactor: string | null;
	confirmations: Confirmation[];
}

interface SwapVerdict {
	state: ActionState;
	reason: string | null;
	confirmations: Confirmation[];
}

const shown = (n: number): string => String(Math.round(n * 10_000) / 10_000);
const rupees = (n: number): string =>
	`₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export async function judgeSwap(row: Swap): Promise<SwapVerdict> {
	// What the account's own records showed: kept from the proposal, never re-read.
	const broker = row.confirmations.filter(
		(c) => c.source === "holdings" || c.source === "broker_credit",
	);
	const factor = Number(row.quantityFactor);
	const intoId = row.counterpartInstrumentId;
	const lastTrade = lastTradeOf(row.exDate);
	const out = await symbolOf(row.instrumentId);
	const into = intoId ? await symbolOf(intoId) : "";
	const wait = (why: string, found: Confirmation[]): SwapVerdict => ({
		state: "review",
		reason: `${why}: check the company's scheme for the ratio and the record date`,
		confirmations: found,
	});
	if (!intoId || !(factor > 0) || broker.length === 0)
		return wait("Read from one account's holdings", broker);

	const found: Confirmation[] = [...broker];
	// The old company's own notice; else the new one's, naming the old company.
	const oldNotice = oldCompanyNotice(
		await filingsAt(row.instrumentId, lastTrade),
		lastTrade,
	);
	const notice =
		oldNotice ??
		newCompanyNotice(
			await filingsAt(intoId, lastTrade),
			lastTrade,
			await nameOf(row.instrumentId),
		);
	if (notice)
		found.push({
			source: "nse_announcement",
			detail: noticeWords(notice, oldNotice ? out : into),
		});

	const closes = await closesOn(row.instrumentId, intoId, lastTrade);
	const verdict = closes ? ratioVerdict(factor, closes.old, closes.new) : null;
	const prices =
		closes &&
		`${out} closed at ${rupees(closes.old)} and ${into} at ${rupees(closes.new)} on ${closes.day}: ×${shown(closes.old / closes.new)}`;
	if (closes && verdict === "agrees")
		found.push({
			source: "market_ratio",
			factor: closes.old / closes.new,
			detail: prices ?? undefined,
		});
	if (closes && verdict === "disagrees")
		return {
			state: "review",
			reason:
				closes.old > closes.new * factor
					? `${out} traded above what its ${into} shares were worth (×${shown(factor)}): cash or another security may have come on top. ${prices}`
					: `The two shares' prices do not fit ×${shown(factor)}: ${prices}`,
			confirmations: found,
		};
	if (notice) {
		// The counts set the ratio, and only when they fit one ratio alone.
		const counts = countsOf(
			broker.find((c) => c.source === "holdings")?.detail,
		);
		const terms = counts && swapTerms(counts.out, counts.arrived);
		if (!terms?.exact)
			return {
				state: "review",
				reason: counts
					? `${counts.out} → ${counts.arrived} shares fits more than one ratio: NSE confirms the merger; the ratio needs the company's scheme`
					: "NSE confirms the merger; the ratio needs the company's scheme",
				confirmations: found,
			};
		return { state: "applies", reason: null, confirmations: found };
	}
	return wait(
		`No NSE notice of a scheme for ${out} or ${into} when ${out} stopped trading on ${lastTrade}`,
		found,
	);
}

function noticeWords(notice: SchemeNotice, symbol: string): string {
	if (notice.kind === "record_date")
		return `${symbol}'s record date for the scheme: ${notice.on}`;
	if (notice.kind === "suspension")
		return `NSE suspended ${symbol} from ${notice.on} for the scheme`;
	return `${symbol} allotted shares under the scheme on ${notice.on}`;
}

const symbolOf = async (instrumentId: string): Promise<string> =>
	db.instruments.where({ id: instrumentId }).get("symbolCanonical");
const nameOf = async (instrumentId: string): Promise<string> =>
	db.instruments.where({ id: instrumentId }).get("name");

/**
 * The old share's last close and the new one's on the same day: from Kosh's
 * prices, else from the exchanges' files for that day (the new company is
 * often not priced yet: nobody held it).
 */
async function closesOn(
	oldId: string,
	newId: string,
	lastTrade: string,
): Promise<{ day: string; old: number; new: number } | null> {
	const old = await db.priceBars
		.where({
			instrumentId: oldId,
			barDate: { lte: lastTrade, gte: addDays(lastTrade, -7) },
		})
		.order({ barDate: "DESC" })
		.select("barDate", "close")
		.takeOptional();
	if (!old) return null;
	const day = old.barDate;
	const priced = await db.priceBars
		.where({ instrumentId: newId, barDate: day })
		.getOptional("close");
	let close = priced ? Number(priced) : null;
	if (close === null) {
		const isins = await isinsOf(newId);
		for (const exchange of [NSE, BSE]) {
			const file = await fromDayFile(exchange, day, isins);
			const row = file?.day === day ? [...file.rows.values()][0] : undefined;
			if (row) {
				close = Number(row.close);
				break;
			}
		}
	}
	return close ? { day, old: Number(old.close), new: close } : null;
}
