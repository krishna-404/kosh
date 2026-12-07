import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import type { GroupsCompared, Holding, Returns, Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { Directory, DirectoryAccount, Group } from "@connected-repo/zod-schemas/kosh/people.zod";
import { shortBenchmark } from "@frontend/copy/baseline.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";

/**
 * The Overview's reading of the figures: what the money did,
 * how "ahead" and "behind" are worded, which scripts and groups make the
 * short lists. Everything here is pure — no figure is made up, only chosen,
 * ordered and worded.
 */

const num = (amount: string | null): number => {
	const n = Number(amount);
	return Number.isFinite(n) ? n : 0;
};

/** Amounts are shown to the rupee, so anything under 50 paise shows as nothing. */
export const roundsToZero = (amount: number): boolean => Math.abs(amount) < 0.5;

/**
 * Figures from the selection or period being left stay on screen until the
 * new ones arrive — dimmed, so they are not read as the new ones.
 */
export const staleSx = (stale: boolean) => ({ opacity: stale ? 0.55 : 1, transition: "opacity 200ms" }) as const;

// ─── Greeting ───────────────────────────────────────────────────────────

type DayPart = keyof typeof OVERVIEW.greeting;

/** Morning from 5, afternoon from noon, evening from 5pm (and through the night). */
export const dayPart = (hour: number): DayPart => {
	if (hour >= 5 && hour < 12) return "morning";
	if (hour >= 12 && hour < 17) return "afternoon";
	return "evening";
};

// ─── Which accounts a selection covers ──────────────────────────────────

/** The accounts a scope covers, from the directory; null while that cannot be known. */
export const accountsInScope = (
	scope: Scope,
	directory: Directory | undefined,
	groups: readonly Group[] | undefined,
): DirectoryAccount[] | null => {
	if (!directory) return null;
	if (scope.kind === "everything") return directory.accounts;
	if (scope.kind === "account") return directory.accounts.filter((a) => a.id === scope.id);
	if (scope.kind === "holder") return directory.accounts.filter((a) => a.personId === scope.id);
	const group = groups?.find((g) => g.id === scope.id);
	if (!group) return null;
	const ids = new Set(group.accountIds);
	return directory.accounts.filter((a) => ids.has(a.id));
};

/** How many people those accounts belong to. */
export const peopleIn = (accounts: readonly DirectoryAccount[] | null): number | null =>
	accounts ? new Set(accounts.map((a) => a.personId)).size : null;

/** The first account the person may upload a statement to (view-only accounts cannot take one). */
export const firstToUpload = (accounts: readonly DirectoryAccount[] | null): DirectoryAccount | null => {
	const editable = accounts?.filter((a) => a.myLevel !== "view") ?? [];
	// A broker's statement first; something entered by hand only when that is all there is.
	return editable.find((a) => !a.assetKind) ?? editable[0] ?? null;
};

// ─── How the money moved ────────────────────────────────────────────────

/** What made the gain, as the card names it. */
export type GainSource = "priceGains" | "dividends" | "interest" | "fees" | "fno";

interface MoneyStory {
	/** Worth when the period starts; 0 when it starts at the beginning. */
	start: number;
	putIn: number;
	takenOut: number;
	/** Of `takenOut`: dividends, paid straight to the holder's bank. */
	dividendsToBank: number;
	/** Cash F&O took from the account's money (its losses and charges), and cash it added, while it is kept apart from shares. */
	toFno: number;
	fromFno: number;
	today: number;
	/** What the money made: what came back and what it is worth, less what it started as and what went in. */
	made: number;
	/** Where `made` came from; the parts add up to it exactly. Price gains first, then what is not nothing. */
	sources: { key: GainSource; amount: number }[];
	/** Nothing went in, nothing came out and nothing is held: there is no story to tell. */
	nothing: boolean;
}

/**
 * The card's reading of the figures: what went in, what came of it, and the
 * difference. Price gains are taken as what is left once dividends, interest
 * and fees are counted — the server works them out the same way — so the
 * sources add up to what was made to the paisa.
 */
export const moneyStory = (moved: Returns["moved"]): MoneyStory => {
	const start = num(moved.opening);
	const putIn = num(moved.putIn);
	const takenOut = num(moved.takenOut);
	const today = num(moved.closing);
	// F&O kept apart from shares: what it took from the cash went out of the
	// shares' money, what it added came in — neither is the shares' gain.
	// Counted in the return instead (`fnoGain`), it is one of the gain's sources.
	const fno = num(moved.fno ?? null);
	const toFno = fno < 0 ? -fno : 0;
	const fromFno = fno > 0 ? fno : 0;
	const made = today + takenOut + toFno - start - putIn - fromFno;
	const dividends = num(moved.dividends);
	const interest = num(moved.interest);
	const fees = num(moved.fees);
	const fnoGain = num(moved.fnoGain ?? null);
	const sources: MoneyStory["sources"] = [
		{ key: "priceGains", amount: made - dividends - interest + fees - fnoGain },
		{ key: "dividends", amount: dividends },
		{ key: "interest", amount: interest },
		{ key: "fno", amount: fnoGain },
		{ key: "fees", amount: -fees },
	];
	return {
		start,
		putIn,
		takenOut,
		toFno,
		fromFno,
		dividendsToBank: num(moved.dividendsToBank ?? null),
		today,
		made,
		sources: sources.filter((s) => s.key === "priceGains" || !roundsToZero(s.amount)),
		nothing: [start, putIn, takenOut, today, fno].every(roundsToZero),
	};
};

// ─── Ahead of, or behind, the same money elsewhere ──────────────────────

type Benchmark = Returns["benchmarks"][number];

/** Where the money stands against one benchmark — or why that cannot be said. */
type Standing =
	| { slug: string; name: string; state: "ahead" | "behind" | "level"; amount: number }
	| { slug: string; name: string; state: "none"; why: "startsLater"; from: string }
	| { slug: string; name: string; state: "none"; why: "loading" | "unknown" };

/** "NIFTY", "gold" — how a benchmark is called mid-sentence. */
export const shortName = (benchmark: Pick<Benchmark, "slug" | "name">): string => shortBenchmark(benchmark);

/** Whether the same-money figure for a benchmark can be shown at all. */
export const hasFigure = (benchmark: Benchmark): boolean =>
	benchmark.availableFrom === null && benchmark.value !== null && benchmark.ahead !== null;

export const standingOf = (benchmark: Benchmark, pricesLoading: boolean): Standing => {
	const base = { slug: benchmark.slug, name: shortName(benchmark) };
	// Prices that start after the period does cannot carry "the same money" through it.
	if (benchmark.availableFrom !== null)
		return { ...base, state: "none", why: "startsLater", from: benchmark.availableFrom };
	if (benchmark.value === null || benchmark.ahead === null)
		return { ...base, state: "none", why: pricesLoading ? "loading" : "unknown" };
	const ahead = num(benchmark.ahead);
	if (roundsToZero(ahead)) return { ...base, state: "level", amount: 0 };
	return { ...base, state: ahead > 0 ? "ahead" : "behind", amount: Math.abs(ahead) };
};

/** Why a baseline has no figure beside the person's money, in a few words. */
export const whyNoFigure = (s: Standing): string => {
	if (s.state !== "none") return "";
	if (s.why === "startsLater") return OVERVIEW.noFigureStartsLater(s.name, formatDate(s.from));
	return s.why === "loading" ? OVERVIEW.noFigureLoading(s.name) : OVERVIEW.noFigure(s.name);
};

/** A run of words; `strong` runs are the figures, set in bold. */
interface Segment {
	text: string;
	strong?: true;
}

/**
 * "₹7,62,000 ahead of NIFTY and ₹5,12,000 behind gold, on exactly the same
 * deposits and withdrawals." Each benchmark is said truthfully — ahead,
 * behind or level — and one with no figure gets its reason instead.
 */
export const aheadSentence = (standings: readonly Standing[]): Segment[] => {
	const compared = standings.filter((s) => s.state !== "none");
	const out: Segment[] = [];
	compared.forEach((s, index) => {
		if (index > 0) out.push({ text: index === compared.length - 1 ? OVERVIEW.and : OVERVIEW.comma });
		if (s.state === "level") {
			out.push({ text: index === 0 ? OVERVIEW.levelWith(s.name) : OVERVIEW.levelWithLower(s.name) });
		} else if (s.state === "ahead") {
			out.push({ text: `${formatMoney(s.amount)} ${MONEY.ahead}`, strong: true });
			out.push({ text: OVERVIEW.aheadOf(s.name) });
		} else if (s.state === "behind") {
			out.push({ text: `${formatMoney(s.amount)} ${MONEY.behind}`, strong: true });
			out.push({ text: OVERVIEW.behindOf(s.name) });
		}
	});
	if (compared.length > 0) out.push({ text: OVERVIEW.sameDeposits });

	for (const s of standings) {
		if (s.state !== "none") continue;
		const why =
			s.why === "startsLater"
				? OVERVIEW.noFigureStartsLater(s.name, formatDate(s.from))
				: s.why === "loading"
					? OVERVIEW.noFigureLoading(s.name)
					: OVERVIEW.noFigure(s.name);
		out.push({ text: out.length > 0 ? ` ${why}` : why });
	}
	return out;
};

export const sentenceText = (segments: readonly Segment[]): string => segments.map((s) => s.text).join("");

/** The benchmark the hero's third figure is about: the person's baseline, which the server lists first. */
export const primaryBenchmark = (benchmarks: readonly Benchmark[]): Benchmark | null => benchmarks[0] ?? null;

// ─── Scripts ahead of and behind the baseline ───────────────────────────

export interface Movers {
	/** The scripts furthest ahead, by rupees, furthest first. */
	ahead: Holding[];
	/** The scripts furthest behind, by rupees, furthest first. */
	behind: Holding[];
	aheadCount: number;
	behindCount: number;
	/** Scripts with no comparison — in neither list. */
	uncompared: number;
	total: number;
}

/** The top few scripts each way by rupee effect. A script with no comparison is in neither list. */
export const topMovers = (holdings: readonly Holding[], count = 3): Movers => {
	const compared = holdings
		.filter((h) => h.effect !== null)
		.map((holding) => ({ holding, effect: num(holding.effect) }));
	const byName = (a: { holding: Holding }, b: { holding: Holding }) => a.holding.name.localeCompare(b.holding.name);
	const ahead = compared.filter((c) => c.effect > 0).sort((a, b) => b.effect - a.effect || byName(a, b));
	const behind = compared.filter((c) => c.effect < 0).sort((a, b) => a.effect - b.effect || byName(a, b));
	return {
		ahead: ahead.slice(0, count).map((c) => c.holding),
		behind: behind.slice(0, count).map((c) => c.holding),
		aheadCount: ahead.length,
		behindCount: behind.length,
		uncompared: holdings.length - compared.length,
		total: holdings.length,
	};
};

/** "Anil · Zerodha, HUF · Zerodha" while the names fit; "3 accounts" beyond that. */
export const heldInLine = (labels: readonly string[], named = 2): string =>
	labels.length <= named ? labels.join(", ") : OVERVIEW.scripts.accounts(labels.length);

/** The longest bar on a diverging scale: the largest size among the values there are. */
export const largest = (values: readonly (number | null)[]): number =>
	values.reduce<number>((max, value) => (value === null ? max : Math.max(max, Math.abs(value))), 0);

// ─── Groups ─────────────────────────────────────────────────────────────

export type GroupRow = GroupsCompared["groups"][number];

/** A group with under a year of history is shown, but not ranked. */
export const isRanked = (group: GroupRow): boolean => !group.shortHistory && group.aheadPoints !== null;

/** The few groups furthest ahead of the baseline on their own money; unranked ones follow, in the order given. */
export const topGroups = (groups: readonly GroupRow[], count = 3): GroupRow[] => {
	const ranked = groups.filter(isRanked).sort((a, b) => (b.aheadPoints ?? 0) - (a.aheadPoints ?? 0));
	const rest = groups.filter((g) => !isRanked(g));
	return [...ranked, ...rest].slice(0, count);
};
