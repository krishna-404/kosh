import { listDividends } from "@backend/modules/dividends/services/dividends.service";
import {
	markMissing,
	markReceived,
	recordReceipt,
	reopenDividend,
} from "@backend/modules/dividends/services/receipts.dividends.service";
import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import {
	dividendListZod,
	dividendReceiptInputZod,
	markReceivedInputZod,
} from "@connected-repo/zod-schemas/kosh/income.zod";
import { z } from "zod";

// Dividends on one account. Anyone who can see the account sees them;
// recording what reached the bank needs edit. Nothing here changes returns:
// they count what the announcement says.

const ok = z.object({ ok: z.literal(true) });
const one = z.object({ dividendId: z.string() });

const list = rpcPortfolioProcedure
	.input(z.object({ accountId: z.string() }))
	.output(dividendListZod)
	.handler(({ input }) => listDividends(input.accountId));

// "Arrived as announced" — every open one, or those named.
const received = rpcPortfolioProcedure
	.input(markReceivedInputZod)
	.output(z.object({ marked: z.number().int() }))
	.handler(({ input }) => markReceived(input));

// What reached the bank, when, and the bank's reference.
const receipt = rpcPortfolioProcedure
	.input(dividendReceiptInputZod)
	.output(ok)
	.handler(async ({ input }) => {
		await recordReceipt(input);
		return { ok: true as const };
	});

// "It hasn't come" — to follow up.
const missing = rpcPortfolioProcedure
	.input(one)
	.output(ok)
	.handler(async ({ input }) => {
		await markMissing(input.dividendId);
		return { ok: true as const };
	});

// Clear what was recorded.
const reopen = rpcPortfolioProcedure
	.input(one)
	.output(ok)
	.handler(async ({ input }) => {
		await reopenDividend(input.dividendId);
		return { ok: true as const };
	});

export const dividendsRouter = { list, received, receipt, missing, reopen };
