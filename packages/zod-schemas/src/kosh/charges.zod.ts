import { z } from "zod";
import { periodZod } from "./money.zod.js";

/**
 * What trading and the demat account cost, by kind: brokerage and the taxes
 * and fees on trades (split from each settlement's bill), DP charges on
 * sales, the demat account's yearly fee, and the rest.
 */
export const CHARGE_KINDS = [
	"brokerage",
	"stt",
	"stamp_duty",
	"exchange_txn",
	"sebi_fee",
	"gst",
	"dp_charge",
	"amc",
	"other",
] as const;
export const chargeKindZod = z.enum(CHARGE_KINDS);
export type ChargeKind = z.infer<typeof chargeKindZod>;

const chargeAmountZod = z.object({
	kind: chargeKindZod,
	amount: z.string(),
	/** Worked out from the rates in force, rather than listed by the broker (the bill it is part of is exact). */
	worked: z.boolean(),
});

export const chargesZod = z.object({
	period: periodZod,
	from: z.string(),
	to: z.string(),
	total: z.string(),
	/** Bought and sold in the period: what the trading costs were on. */
	traded: z.string(),
	/** Most first; kinds with nothing are left out. */
	kinds: z.array(chargeAmountZod),
	/** Financial years (April to March), newest first. */
	years: z.array(z.object({ year: z.string(), total: z.string(), kinds: z.array(chargeAmountZod) })),
	/** The shares trading costs and DP charges were on, most first. */
	shares: z.array(z.object({ instrumentId: z.string(), symbol: z.string(), name: z.string(), amount: z.string() })),
	/** Charges no share is named for: the demat account's fee, and others. */
	unassigned: z.string(),
});
export type Charges = z.infer<typeof chargesZod>;
