import { db } from "@backend/db/db";
import { getMarketState } from "@backend/modules/market-data/services/prices.market.service";
import { requestMarketSync } from "@backend/modules/market-data/services/sync.market.service";
import { getCharges } from "@backend/modules/metrics/services/charges.metrics.service";
import { getFno } from "@backend/modules/metrics/services/fno.metrics.service";
import {
	getGroupsCompared,
	getWhatIf,
} from "@backend/modules/metrics/services/groups.metrics.service";
import { getHoldings } from "@backend/modules/metrics/services/holdings.metrics.service";
import { marketSyncEnabled } from "@backend/modules/metrics/services/ledger_changed";
import { getMoves } from "@backend/modules/metrics/services/moves.metrics.service";
import { getPnl } from "@backend/modules/metrics/services/pnl.metrics.service";
import { getReturns } from "@backend/modules/metrics/services/returns.metrics.service";
import { getScript } from "@backend/modules/metrics/services/script.metrics.service";
import { getSectors } from "@backend/modules/metrics/services/sectors.metrics.service";
import { getSold } from "@backend/modules/metrics/services/sold.metrics.service";
import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import { chargesZod } from "@connected-repo/zod-schemas/kosh/charges.zod";
import { fnoInputZod, fnoZod } from "@connected-repo/zod-schemas/kosh/fno.zod";
import {
	groupsComparedZod,
	holdingsInputZod,
	holdingsZod,
	marketStatusZod,
	moneyInputZod,
	returnsZod,
	scriptInputZod,
	scriptZod,
	spanInputZod,
	whatIfInputZod,
	whatIfZod,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import {
	movesInputZod,
	movesZod,
} from "@connected-repo/zod-schemas/kosh/moves.zod";
import { pnlInputZod, pnlZod } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import {
	sectorsInputZod,
	sectorsZod,
} from "@connected-repo/zod-schemas/kosh/sectors.zod";
import {
	soldInputZod,
	soldZod,
} from "@connected-repo/zod-schemas/kosh/sold.zod";

// Value, returns and "the same money elsewhere". Every endpoint takes a
// selection of accounts and works only over the ones the caller can see —
// the selection is resolved against their access, and the tables underneath
// are scoped to it as well.

// Value, return, the same money in NIFTY and gold, and what moved it.
const returns = rpcPortfolioProcedure
	.input(moneyInputZod)
	.output(returnsZod)
	.handler(({ input }) => getReturns(input.scope, input.period, input.range));

// Every share and fund held, each over the header's days against the same money in the baseline.
const holdings = rpcPortfolioProcedure
	.input(holdingsInputZod)
	.output(holdingsZod)
	.handler(({ input }) =>
		getHoldings(input.scope, input.includeSold, input.period, input.range),
	);

// The latest day, week, month, quarter and year: the selection and each
// script held now, against the baseline over the same days, weakest first.
const moves = rpcPortfolioProcedure
	.input(movesInputZod)
	.output(movesZod)
	.handler(({ input }) => getMoves(input.scope, input.range));

// What is held now by sector, each against the baseline over the header's days.
const sectors = rpcPortfolioProcedure
	.input(sectorsInputZod)
	.output(sectorsZod)
	.handler(({ input }) => getSectors(input.scope, input.period, input.range));

// What the money made or lost in the header's days, and where: by script, split
// into sales, dividends and the change in value of what is held, and by sector.
const pnl = rpcPortfolioProcedure
	.input(pnlInputZod)
	.output(pnlZod)
	.handler(({ input }) => getPnl(input.scope, input.period, input.range));

// Every script sold in the header's days, against the same shares kept instead: did selling pay?
const sold = rpcPortfolioProcedure
	.input(soldInputZod)
	.output(soldZod)
	.handler(({ input }) => getSold(input.scope, input.period, input.range));

// One share or fund: where it is held, its buys and sells, its price.
const script = rpcPortfolioProcedure
	.input(scriptInputZod)
	.output(scriptZod)
	.handler(({ input }) =>
		getScript(input.scope, input.instrumentId, input.period, input.range),
	);

// The caller's groups, side by side.
const groups = rpcPortfolioProcedure
	.input(spanInputZod)
	.output(groupsComparedZod)
	.handler(({ input }) => getGroupsCompared(input.period, input.range));

const whatIf = rpcPortfolioProcedure
	.input(whatIfInputZod)
	.output(whatIfZod)
	.handler(({ input }) => getWhatIf(input.groupId, input.period, input.range));

// What trading and the demat accounts cost, by kind, year and share.
const charges = rpcPortfolioProcedure
	.input(moneyInputZod)
	.output(chargesZod)
	.handler(({ input }) => getCharges(input.scope, input.period, input.range));

// F&O, apart from shares: its net by year from the ledger, and what made it
// up (contracts, underlyings, charges) from the tax reports in.
const fno = rpcPortfolioProcedure
	.input(fnoInputZod)
	.output(fnoZod)
	.handler(({ input }) => getFno(input.scope, input.period, input.range));

// Where prices stand, and a nudge to fetch what is missing. Fetching is a
// background job shared by everyone; asking for it twice does nothing extra.
const market = rpcPortfolioProcedure
	.output(marketStatusZod)
	.handler(async () => {
		const state = await getMarketState();
		const newest = await db.priceBars
			.order({ barDate: "DESC" })
			.select("barDate")
			.takeOptional();
		// Something is held that the price files have never been gone through for.
		const loading = await db.instruments
			.where({ pricedThrough: null, slug: null })
			.whereExists(
				db.trades.unscope("default").where({ isLive: true }),
				"trades.instrumentId",
				"instruments.id",
			)
			.exists();
		if (loading && marketSyncEnabled()) requestMarketSync();
		return {
			pricesAsOf: newest?.barDate ?? null,
			lastSyncAt: state.lastSyncAt,
			// The detail of a failed fetch (addresses, symbols, error text) is for
			// the server's log; people are told only that it did not finish.
			note: state.lastSyncOk ? state.lastSyncNote : null,
			trouble: state.lastSyncOk ? null : SYNC_TROUBLE,
			loading,
		};
	});

const SYNC_TROUBLE =
	"Kosh couldn’t reach the exchange or the fund-price service on its last try";

export const moneyRouter = {
	returns,
	holdings,
	moves,
	sectors,
	pnl,
	sold,
	script,
	groups,
	whatIf,
	market,
	charges,
	fno,
};
