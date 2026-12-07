import { db } from "@backend/db/db";
import {
	closeOn,
	getMarketState,
} from "@backend/modules/market-data/services/prices.market.service";
import { countQuestions } from "@backend/modules/questions/questions.service";
import { callersSafeRate } from "@backend/modules/users/services/safe_rate.users.service";
import type {
	DateRange,
	Period,
	Returns,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { chartDates, chartFlows } from "./chart.metrics";
import { addDays, daysBetween, money } from "./dates.metrics";
import { riskOf } from "./risk.metrics.service";
import {
	loadSelection,
	resolveScope,
	valueOn,
} from "./selection.metrics.service";
import type { ExternalFlow } from "./series.types.metrics";
import {
	afterFees,
	coreReturns,
	shadowOf,
	type Window,
	windowFor,
} from "./window.metrics";

// Returns for any selection of accounts over any window — the same sums
// whether the selection is one account, a holder, a saved group or
// everything, which is what keeps those views consistent with each other
// (docs/kosh/03-metrics-spec.md).

interface AccountSummary {
	value: string | null;
	xirr: number | null;
	/** The caller's baseline's return on the same money. */
	benchmarkXirr: number | null;
}

/**
 * Value, return and the caller's baseline's return on the same money for each account on
 * its own, since it started — what lists of accounts show beside each row.
 * All null for an account with nothing in it yet.
 */
export async function summarizeAccounts(
	accountIds: readonly string[],
): Promise<Map<string, AccountSummary>> {
	const out = new Map<string, AccountSummary>();
	if (accountIds.length === 0) return out;
	const { closes, baseline } = await loadBenchmarks();
	for (const id of accountIds) {
		const selection = await loadSelection([id]);
		if (selection.start === null) {
			out.set(id, { value: null, xirr: null, benchmarkXirr: null });
			continue;
		}
		const w = windowFor(selection, "all");
		const gross = coreReturns(selection, w);
		const core = afterFees(selection, gross, w) ?? gross;
		const shadow = baseline
			? shadowOf(core, w, closes.get(baseline.instrumentId))
			: null;
		out.set(id, {
			value: money(core.closing),
			xirr: core.xirr,
			benchmarkXirr: shadow?.xirr ?? null,
		});
	}
	return out;
}

const sumIn = (items: { date: string; amount: number }[], w: Window): number =>
	items.reduce(
		(sum, i) => (i.date > w.from && i.date <= w.to ? sum + i.amount : sum),
		0,
	);

/**
 * Whether prices for something held are still on their way for the first
 * time: it has no price at all, and the price files have not been gone
 * through for it yet. (Gone through and still nothing means it has no market
 * price — that is `unpricedHoldings`, not "loading".)
 */
export async function pricesLoading(
	unpriced: readonly string[],
): Promise<boolean> {
	if (unpriced.length === 0) return false;
	return db.instruments
		.where({ id: { in: [...unpriced] }, pricedThrough: null })
		.exists();
}

export async function getReturns(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null = null,
): Promise<Returns> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);
	// `gross` is the accounts as their statements show them; `core` — what
	// every headline figure uses — also counts a manager's fees paid from outside.
	const gross = coreReturns(selection, w);
	const net = afterFees(selection, gross, w);
	const core = net ?? gross;
	const { list, closes, baseline } = await loadBenchmarks();
	const days = daysBetween(w.from, w.to);

	const shadows = list.map((b) => ({
		b,
		shadow: shadowOf(core, w, closes.get(b.instrumentId)),
	}));
	const chartDays = selection.start ? chartDates(w, selection.start) : [];

	const fees = selection.series.reduce((sum, s) => sum + sumIn(s.fees, w), 0);
	const interest = selection.series.reduce(
		(sum, s) => sum + sumIn(s.interest, w),
		0,
	);
	// Dividends go straight to the holder's bank: earned by the account, and gone from it the same day.
	const dividendsToBank = gross.flows.reduce(
		(sum, f) => (f.what === "dividend" ? sum - f.amount : sum),
		0,
	);
	// A REIT's or InvIT's capital paid back goes to the bank with them, but it
	// is the holder's own money returning — part of what the price did, not income.
	const capitalBack = selection.series.reduce(
		(sum, s) =>
			sum +
			sumIn(
				s.dividends.map((d) => ({ date: d.date, amount: d.capital })),
				w,
			),
		0,
	);
	const dividends = dividendsToBank - capitalBack;
	// Money moved between the shares and F&O (ADR-040), F&O kept apart: from
	// the shares' side it is money in or out like any other, so only its net
	// is added to put in or taken out — margin going back and forth is not
	// counted again each time. Counted in the return (the header's F&O kind
	// with equity and commodity), F&O is no flow at all but part of the gain:
	// `fnoGain`.
	const fnoNet = gross.flows.reduce(
		(sum, f) => (f.what === "fno" ? sum + f.amount : sum),
		0,
	);
	const fnoGain = selection.fnoCounted
		? selection.series.reduce((sum, s) => sum + sumIn(s.fno, w), 0)
		: 0;
	const putIn =
		gross.flows.reduce(
			(sum, f) => (f.amount > 0 && f.what !== "fno" ? sum + f.amount : sum),
			0,
		) + Math.max(fnoNet, 0);
	const takenOut =
		gross.flows.reduce(
			(sum, f) => (f.amount < 0 && f.what !== "fno" ? sum - f.amount : sum),
			0,
		) + Math.max(-fnoNet, 0);
	const baselineBefore = shadowOf(
		gross,
		w,
		closes.get(baseline?.instrumentId ?? ""),
	);
	const gains = core.closing - core.opening - putIn + takenOut;

	const labels = new Map(
		(scope.accountIds.length > 0
			? await db.brokerAccounts
					.where({ id: { in: scope.accountIds } })
					.select("id", "label")
			: []
		).map((a) => [a.id, a.label]),
	);
	const waiting = await countQuestions();
	const firstDay =
		w.from < (selection.start ?? w.from)
			? 0
			: daysBetween(selection.start as string, w.from);
	let daysOnOldPrices = 0;
	for (let i = Math.max(0, firstDay); i < selection.oldPrice.length; i++)
		daysOnOldPrices += selection.oldPrice[i] as number;
	const pricesAsOf =
		selection.series
			.map((s) => s.pricesAsOf)
			.filter((d): d is string => d !== null)
			.sort()
			.pop() ?? null;

	const what: Record<ExternalFlow["what"], string> = {
		deposit: "Put in",
		withdrawal: "Taken out",
		opening_balance: "Already in the account when its ledger starts",
		bought: "Bought (no ledger in — counted as put in)",
		sold: "Sold (no ledger in — counted as taken out)",
		tendered: "Sold in a buyback or offer, paid to the holder’s bank",
		dividend: "Dividend, paid to the holder’s bank",
		manager_fee: "Fund manager’s fee, paid from outside the account",
		fno: "Cash moved between the shares and F&O, which is kept apart",
		income: "Interest, coupon or rent paid out to the holder",
	};

	return {
		scope: {
			kind: scope.kind,
			label: scope.label,
			accounts: scope.accountIds.length,
		},
		window: { from: addDays(w.from, 1), to: w.to, days },
		pricesAsOf,
		value: money(core.closing),
		xirr: core.xirr,
		twr: core.twr ? core.twr.annualized : null,
		growth: core.twr ? core.twr.cumulative : null,
		benchmarks: shadows.map(({ b, shadow }) => ({
			slug: b.slug,
			name: b.name,
			proxy: b.proxy,
			value: shadow.value === null ? null : money(shadow.value),
			xirr: shadow.xirr,
			ahead: shadow.value === null ? null : money(core.closing - shadow.value),
			availableFrom: shadow.availableFrom,
		})),
		moved: {
			opening: money(core.opening),
			putIn: money(putIn),
			takenOut: money(takenOut),
			priceGains: money(gains + fees - interest - dividends - fnoGain),
			dividends: money(dividends),
			dividendsToBank: money(dividendsToBank),
			...(Math.abs(fnoGain) >= 0.005 ? { fnoGain: money(fnoGain) } : {}),
			deposits: gross.flows.filter(
				(f) => f.amount > 0 && f.what !== "manager_fee" && f.what !== "fno",
			).length,
			withdrawals: gross.flows.filter(
				(f) => f.amount < 0 && f.what !== "dividend" && f.what !== "fno",
			).length,
			interest: money(interest),
			fees: money(fees),
			closing: money(core.closing),
		},
		risk: riskOf({
			daily: core.twr?.dailyReturns ?? [],
			chartDates: chartDays,
			closing: core.closing,
			xirr: core.xirr,
			twr: core.twr ? core.twr.annualized : null,
			safeRate: await callersSafeRate(),
			benchmarks: list.map((b) => ({
				slug: b.slug,
				name: b.name,
				closes: closes.get(b.instrumentId),
			})),
		}),
		chart: {
			dates: chartDays,
			you: chartDays.map((d) => Math.round(valueOn(selection, d))),
			benchmarks: shadows.map(({ b, shadow }) => {
				const prices = closes.get(b.instrumentId);
				let step = -1;
				return {
					slug: b.slug,
					values: chartDays.map((d) => {
						while (
							step + 1 < shadow.steps.length &&
							(shadow.steps[step + 1] as { date: string }).date <= d
						)
							step++;
						const price = closeOn(prices, d);
						return step < 0 || price === null
							? null
							: Math.round(
									(shadow.steps[step] as { units: number }).units * price,
								);
					}),
				};
			}),
			flows: chartFlows(gross.flows),
		},
		flags: {
			empty: selection.start === null,
			accountsWithoutLedger: selection.series.filter(
				(s) => s.basis === "trades",
			).length,
			unpricedHoldings: selection.series.reduce(
				(sum, s) => sum + s.unpriced.length,
				0,
			),
			daysOnOldPrices,
			questionsWaiting: scope.accountIds.reduce(
				(sum, id) => sum + (waiting.get(id) ?? 0),
				0,
			),
			shortWindow: days < 365,
			pricesLoading: await pricesLoading(
				selection.series.flatMap((x) => x.unpriced),
			),
		},
		fees: net
			? {
					total: money(
						net.flows.reduce(
							(sum, f) => (f.what === "manager_fee" ? sum + f.amount : sum),
							0,
						),
					),
					xirrBefore: gross.xirr,
					aheadPointsBefore:
						gross.xirr !== null && baselineBefore.xirr !== null
							? gross.xirr - baselineBefore.xirr
							: null,
				}
			: null,
		trail: {
			flows: [
				...(Math.abs(core.opening) >= 0.005
					? [
							{
								date: w.from,
								amount: money(-core.opening),
								what: "Value at the start of the window",
								account: null,
							},
						]
					: []),
				...core.flows.slice(0, 500).map((f) => ({
					date: f.date,
					amount: money(-f.amount),
					what: what[f.what],
					account: labels.get(f.accountId) ?? null,
				})),
				{
					date: w.to,
					amount: money(core.closing),
					what: "Value today",
					account: null,
				},
			],
			solver: core.solver,
			notes: [
				"Return is the yearly rate at which the money put in, on the days it was put in, grows to the money taken out and the value today (XIRR, actual days over 365).",
				...(core.flows.length > 500
					? [`${core.flows.length - 500} more flows are not listed here.`]
					: []),
				...(await marketNote()),
			],
		},
	};
}

async function marketNote(): Promise<string[]> {
	const state = await getMarketState();
	// Only worth saying when the last fetch could not finish.
	return state.lastSyncOk
		? []
		: [
				"Prices: the last fetch could not finish, so the newest prices may be missing.",
			];
}
