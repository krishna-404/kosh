import {
	type CloseSeries,
	closeOn,
} from "@backend/modules/market-data/services/prices.market.service";
import {
	growthOnDates,
	monthlyReturns,
	recoveryAfter,
	underwaterOnDates,
} from "@connected-repo/finance-math/path";
import {
	annualizedReturn,
	annualizedVolatility,
	downsideDeviation,
	maxDrawdown,
	sharpeRatio,
	sortinoRatio,
	TRADING_DAYS_PER_YEAR,
} from "@connected-repo/finance-math/risk";
import type { DailyReturn } from "@connected-repo/finance-math/twr";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { RiskDetail } from "@connected-repo/zod-schemas/kosh/risk.zod";
import { addDays, isWeekday, money } from "./dates.metrics";

// How bumpy the ride was: volatility, Sharpe, Sortino and the biggest fall,
// measured on market days of the time-weighted series — and, for their
// notes, the same days said in the person's own money, drawn, and set beside
// each benchmark over the very same days.

/** Fewer market days than this and a ride figure is noise, so none is shown. */
const MIN_RISK_SAMPLES = 60;

const okOrNull = (r: { status: string; value?: number }): number | null =>
	r.status === "ok" && r.value !== undefined && Number.isFinite(r.value)
		? r.value
		: null;

/** The four ride figures for one series of market-day returns. */
function rideOf(days: readonly DailyReturn[], safeRate: number) {
	const values = days.map((d) => d.value);
	const drawdown = maxDrawdown(days, MIN_RISK_SAMPLES);
	return {
		values,
		yearly: okOrNull(annualizedReturn(values, MIN_RISK_SAMPLES)),
		volatility: okOrNull(annualizedVolatility(values, MIN_RISK_SAMPLES)),
		sharpe: okOrNull(sharpeRatio(values, safeRate, MIN_RISK_SAMPLES)),
		sortino: okOrNull(sortinoRatio(values, safeRate, MIN_RISK_SAMPLES)),
		drawdown: drawdown.status === "ok" ? drawdown : null,
	};
}

/**
 * A benchmark's own returns on the same market days: close to close, a
 * holiday counting as no move. Null when its prices start after these days
 * do — then it is not the same stretch, so not compared.
 */
function benchmarkDays(
	closes: CloseSeries | undefined,
	days: readonly DailyReturn[],
): DailyReturn[] | null {
	const first = days[0];
	if (!first) return null;
	let previous = closeOn(closes, addDays(first.date, -1));
	if (previous === null) return null;
	const out: DailyReturn[] = [];
	for (const day of days) {
		const close = closeOn(closes, day.date) as number;
		out.push({ date: day.date, value: close / previous - 1 });
		previous = close;
	}
	return out;
}

interface RiskInput {
	/** The time-weighted daily returns over the window, every day. */
	daily: readonly DailyReturn[];
	/** The value-over-time chart's dates: the drawings line up with it. */
	chartDates: readonly string[];
	/** Value today, to say the biggest fall in rupees. */
	closing: number;
	xirr: number | null;
	twr: number | null;
	/** The no-risk yearly rate Sharpe and Sortino measure against: the person's own, else 6.5%. */
	safeRate: number;
	/** The baseline first. */
	benchmarks: readonly {
		slug: string;
		name: string;
		closes: CloseSeries | undefined;
	}[];
}

export function riskOf(input: RiskInput): Returns["risk"] {
	// A weekend is not a day of no movement: risk is measured on market days.
	const market = input.daily.filter((r) => isWeekday(r.date));
	const you = rideOf(market, input.safeRate);
	const fall = you.drawdown;
	return {
		volatility: you.volatility,
		sharpe: you.sharpe,
		sortino: you.sortino,
		maxDrawdown: fall
			? { fall: fall.drawdown, peak: fall.peakDate, trough: fall.troughDate }
			: null,
		detail:
			you.yearly === null
				? null
				: detailOf(input, market, you.yearly, you.volatility),
	};
}

function detailOf(
	input: RiskInput,
	market: readonly DailyReturn[],
	yearly: number,
	volatility: number | null,
): RiskDetail {
	const values = market.map((d) => d.value);
	const months = monthlyReturns(input.daily);
	const drawdown = maxDrawdown(market, MIN_RISK_SAMPLES);
	const best = market.reduce<DailyReturn | null>(
		(b, d) => (b === null || d.value > b.value ? d : b),
		null,
	);
	const worst = market.reduce<DailyReturn | null>(
		(w, d) => (w === null || d.value < w.value ? d : w),
		null,
	);
	const downside = downsideDeviation(values, input.safeRate);
	return {
		safeRate: input.safeRate,
		days: market.length,
		yearly,
		downside: downside > 0 ? downside : null,
		typicalDay:
			volatility === null
				? null
				: volatility / Math.sqrt(TRADING_DAYS_PER_YEAR),
		typicalDayAmount:
			volatility === null
				? null
				: money(
						(input.closing * volatility) / Math.sqrt(TRADING_DAYS_PER_YEAR),
					),
		typicalYear:
			volatility === null
				? null
				: { low: yearly - volatility, high: yearly + volatility },
		excess: yearly - input.safeRate,
		upDays: values.filter((v) => v > 0).length,
		downDays: values.filter((v) => v < 0).length,
		bestDay: best && { date: best.date, value: best.value },
		worstDay: worst && { date: worst.date, value: worst.value },
		months,
		upMonths: months.filter((m) => m.value > 0).length,
		downMonths: months.filter((m) => m.value < 0).length,
		timing:
			input.xirr !== null && input.twr !== null ? input.xirr - input.twr : null,
		growth: growthOnDates(input.daily, input.chartDates),
		underwater: underwaterOnDates(market, input.chartDates),
		fall:
			drawdown.status === "ok" && drawdown.drawdown > 0
				? {
						...recoveryAfter(market, drawdown.troughDate),
						onToday: money(input.closing * drawdown.drawdown),
					}
				: null,
		benchmarks: input.benchmarks.map((b) => {
			const days = benchmarkDays(b.closes, market);
			const ride = days ? rideOf(days, input.safeRate) : null;
			return {
				slug: b.slug,
				name: b.name,
				yearly: ride?.yearly ?? null,
				volatility: ride?.volatility ?? null,
				sharpe: ride?.sharpe ?? null,
				sortino: ride?.sortino ?? null,
				fall: ride?.drawdown?.drawdown ?? null,
			};
		}),
	};
}
