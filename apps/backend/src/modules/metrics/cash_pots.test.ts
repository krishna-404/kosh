import { describe, expect, it } from "vitest";
import { sharesPart } from "./services/cash_pots.metrics";
import type { ChargePoint } from "./services/charge_parts.metrics";
import type {
	AccountSeries,
	DatedAmount,
	ExternalFlow,
	TradePoint,
} from "./services/series.types.metrics";

// One made-up account that trades shares and F&O from one cash, day by day
// (day 0 = 1 Jan 2022). Every price, trade and amount is invented.
//
//   day  0  ₹1,00,000 put in
//   day  2  100 shares bought at ₹500; settled on day 3 with ₹20 of charges
//   day 10  F&O −₹3,000            (F&O's cash from here for 30 days)
//   day 20  10 shares bought at ₹500, inside F&O's days; ₹5 of charges on day 21
//   day 25  F&O +₹1,000            (another 30 days: F&O's until day 54)
//   day 30  ₹2 interest charged
//   day 50  the share goes to ₹600
//   day 60  F&O −₹50,000: the balance goes below zero (F&O's days 60–89)
//   day 95  ₹10,000 put in, which clears the debt
//  day 119  the last day

const DAYS = 120;
const date = (d: number) => {
	const t = new Date(Date.UTC(2022, 0, 1 + d));
	return t.toISOString().slice(0, 10);
};

const deposits: [day: number, amount: number][] = [
	[0, 100000],
	[95, 10000],
];
const buys: [day: number, settles: number, qty: number, charge: number][] = [
	[2, 3, 100, 20],
	[20, 21, 10, 5],
];
const fnoLines: [day: number, amount: number][] = [
	[10, -3000],
	[25, 1000],
	[60, -50000],
];
const interestLines: [day: number, amount: number][] = [[30, -2]];
const priceOn = (d: number) => (d >= 50 ? 600 : 500);

function build(): AccountSeries {
	const dates = Array.from({ length: DAYS }, (_, d) => date(d));
	const securities = new Float64Array(DAYS);
	const cash = new Float64Array(DAYS);
	const total = new Float64Array(DAYS);
	let held = 0;
	let balance = 0;
	for (let d = 0; d < DAYS; d++) {
		for (const [day, amount] of deposits) if (day === d) balance += amount;
		for (const [day, amount] of fnoLines) if (day === d) balance += amount;
		for (const [day, amount] of interestLines) if (day === d) balance += amount;
		let unsettled = 0;
		for (const [day, settles, qty, charge] of buys) {
			if (day === d) held += qty;
			if (settles === d) balance -= qty * 500 + charge;
			if (day <= d && d < settles) unsettled += qty * 500;
		}
		securities[d] = held * priceOn(d);
		cash[d] = balance - unsettled;
		total[d] = (securities[d] as number) + (cash[d] as number);
	}
	const flows: ExternalFlow[] = [
		...deposits.map(([d, amount]) => ({
			id: `dep:${d}`,
			date: date(d),
			amount,
			what: "deposit" as const,
		})),
		...fnoLines.map(([d, amount]) => ({
			id: `fno:${d}`,
			date: date(d),
			amount,
			what: "fno" as const,
		})),
	].sort((a, b) => a.date.localeCompare(b.date));
	const trades: TradePoint[] = buys.map(([d, , qty, charge]) => ({
		date: date(d),
		instrumentId: "share",
		side: "buy",
		quantity: qty,
		price: 500,
		value: qty * 500,
		charges: charge,
	}));
	const fees: ChargePoint[] = buys.map(([, settles, , charge]) => ({
		date: date(settles),
		amount: charge,
		kind: "trading",
		parts: {},
		worked: false,
		shares: [["share", charge]],
	}));
	const dated = (lines: [number, number][]): DatedAmount[] =>
		lines.map(([d, amount]) => ({ date: date(d), amount }));
	return {
		accountId: "acct",
		start: dates[0] as string,
		dates,
		securities,
		commodity: new Float64Array(DAYS),
		commodityIds: new Set(),
		cash,
		total,
		oldPrice: new Uint8Array(DAYS),
		flows,
		basis: "ledger",
		trades,
		fees,
		interest: dated(interestLines),
		fno: dated(fnoLines),
		dividends: [],
		managerFees: [],
		quantities: new Map([["share", 110]]),
		events: [],
		unpriced: [],
		pricesAsOf: date(DAYS - 1),
	};
}

/** Worth at the end less every flow in: what the money made. */
const made = (s: AccountSeries, flows = s.flows) =>
	(s.total[DAYS - 1] as number) - flows.reduce((sum, f) => sum + f.amount, 0);
const handOvers = (s: AccountSeries) =>
	s.flows
		.filter((f) => f.id.startsWith("cash:"))
		.map((f) => [f.date, f.amount]);
const sumOf = (lines: [number, number][]) =>
	lines.reduce((sum, [, a]) => sum + a, 0);

describe("whose the cash is, shares or F&O", () => {
	const whole = build();
	// What the account made, F&O and all: everything but the deposits.
	const accountMade = made(
		whole,
		whole.flows.filter((f) => f.what === "deposit"),
	);
	const fnoMade = sumOf(fnoLines);

	it("the account's own figures are what the story says", () => {
		// 110 shares up ₹100, less ₹25 of charges, F&O's −₹52,000 and ₹2 of interest.
		expect(accountMade).toBeCloseTo(11000 - 25 - 52000 - 2, 6);
	});

	it("while F&O trades, shares count on their trade dates and keep their own charges", () => {
		const shares = sharesPart(whole, "activity");
		// The shares made their price gain less their own charges — the charges of
		// the buy inside F&O's days too — and nothing of F&O's or its interest.
		expect(made(shares)).toBeCloseTo(11000 - 25, 6);
		expect(shares.fees.map((f) => f.amount)).toEqual([20, 5]);
		expect(shares.interest).toEqual([]);
		// The two parts add up to the account, to the paisa.
		expect(made(shares) + fnoMade - 2).toBeCloseTo(accountMade, 6);

		expect(handOvers(shares)).toEqual([
			// The shares' idle ₹49,980 becomes F&O's margin.
			[date(10), -49980],
			// The buy on day 20 and its charge on day 21, paid from F&O's cash.
			[date(20), 5000],
			[date(21), 5],
			// 30 days after its last line, what is left comes back.
			[date(55), 42973],
			// Out again on day 60.
			[date(60), -42973],
			// Its days end on day 89 in debt: the cash stays F&O's until the
			// deposit on day 95 clears it, and only then comes back.
			[date(96), 2973],
		]);
		// Not the shares' deposit: it went to F&O's debt.
		expect(shares.flows.some((f) => f.id === "dep:95")).toBe(false);
		// The shares' cash is their own only on their days.
		expect(shares.cash[15]).toBe(0);
		expect(shares.cash[45]).toBe(0);
		expect(shares.cash[57]).toBeCloseTo(42973, 6);
		expect(shares.cash[90]).toBe(0);
		expect(shares.cash[100]).toBeCloseTo(2973, 6);
	});

	it("cash always the shares': F&O's own lines are the money moved", () => {
		const shares = sharesPart(whole, "shares");
		expect(handOvers(shares)).toEqual([]);
		expect(
			shares.flows.filter((f) => f.what === "fno").map((f) => f.amount),
		).toEqual([-3000, 1000, -50000]);
		// The interest stays with the shares, whose cash it was charged on.
		expect(made(shares)).toBeCloseTo(11000 - 25 - 2, 6);
		expect(made(shares) + fnoMade).toBeCloseTo(accountMade, 6);
	});

	it("cash always F&O's: only the shares count, each bought on its day", () => {
		const shares = sharesPart(whole, "fno");
		expect(handOvers(shares)).toEqual([
			[date(2), 50000],
			[date(3), 20],
			[date(20), 5000],
			[date(21), 5],
		]);
		expect(made(shares)).toBeCloseTo(11000 - 25, 6);
		expect(Array.from(shares.cash).every((c) => c === 0)).toBe(true);
	});

	it("an account with no F&O is left as it is", () => {
		const plain = { ...whole, fno: [] };
		expect(sharesPart(plain, "activity")).toBe(plain);
	});
});
