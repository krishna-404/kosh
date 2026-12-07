import { z } from "zod";

/**
 * Corporate actions: splits, bonuses, mergers, demergers — decided once, for
 * everyone who held the share. Nobody but a superadmin decides; an action
 * applies on its own only when two independent sources agree.
 */

/** Places a corporate action can be confirmed from. Each counts once, however often it agrees. */
export const CONFIRMATION_SOURCES = [
	/** The exchange's announcement (NSE's corporate-actions feed). */
	"nse_feed",
	/** NSE's daily price file: the close on the ex-date moved by the factor. */
	"nse_prices",
	/** NSE's daily price file: the share took a new ISIN on the ex-date (a face-value change). */
	"nse_isin_change",
	/** BSE's daily price file, for a share NSE does not list: the close moved by the factor. */
	"bse_prices",
	/** BSE's daily price file, for a share NSE does not list: a new ISIN on the ex-date. */
	"bse_isin_change",
	/** A broker credited the shares the action creates, without a trade. */
	"broker_credit",
	/** A broker's holdings statement after the ex-date shows the changed count. */
	"holdings",
	/**
	 * NSE's notice of a merger when the old share stopped trading: its record
	 * date or suspension for the scheme, or the new company's allotment under it.
	 */
	"nse_announcement",
	/** The two companies' closes on the old share's last trading day stand in the swap's ratio. */
	"market_ratio",
	/** A superadmin read the company's filing. */
	"superadmin",
] as const;
export const confirmationSourceZod = z.enum(CONFIRMATION_SOURCES);
export type ConfirmationSource = z.infer<typeof confirmationSourceZod>;

export const confirmationZod = z.object({
	source: confirmationSourceZod,
	/** The factor this source points to, when it points to one. */
	factor: z.number().nullable().optional(),
	/** What it saw, in words: "Close ₹2,898.10 → ₹1,568.50 on 23 Aug 2024". */
	detail: z.string().optional(),
});
export type Confirmation = z.infer<typeof confirmationZod>;

/** Independent sources needed before an action applies without a superadmin. */
export const SOURCES_NEEDED = 2;

export const ACTION_STATES = ["applies", "review", "rejected", "info"] as const;
export const actionStateZod = z.enum(ACTION_STATES);
export type ActionState = z.infer<typeof actionStateZod>;

/**
 * Kinds that change what is held, and so can apply. `extinguishment`: every
 * share cancelled for nothing (an insolvency resolution plan, a scheme) — the
 * holding goes to zero and what it cost is lost. Only a reviewer enters one.
 */
export const HOLDING_ACTIONS = [
	"split",
	"bonus",
	"consolidation",
	"merger",
	"demerger",
	"extinguishment",
] as const;
export const holdingActionZod = z.enum(HOLDING_ACTIONS);
export type HoldingAction = z.infer<typeof holdingActionZod>;

const shareRefZod = z.object({ id: z.string(), symbol: z.string(), name: z.string(), isin: z.string().nullable() });

/** A corporate action as it touches one account — read-only for everyone. */
export const accountActionZod = z.object({
	actionId: z.string(),
	share: shareRefZod,
	actionType: z.string(),
	/**
	 * The exchange's words, or the reviewer's summary. Null when Kosh read it
	 * from brokers' statements: its note names another account's counts.
	 */
	announcement: z.string().nullable(),
	exDate: z.string(),
	/** `applies`: counted · `review`: being checked by Kosh's team, not counted yet. */
	state: z.enum(["applies", "review"]),
	/** Held going into the ex-date, and after it (of the counterpart, for a merger or demerger). */
	quantityBefore: z.string(),
	quantityAfter: z.string().nullable(),
	counterpart: shareRefZod.nullable(),
	/** Where it was confirmed. */
	sources: z.array(confirmationSourceZod),
});
export type AccountAction = z.infer<typeof accountActionZod>;

// ─── Superadmin review ──────────────────────────────────────────────────

export const reviewItemZod = z.object({
	actionId: z.string(),
	share: shareRefZod,
	actionType: z.string(),
	exDate: z.string(),
	recordDate: z.string().nullable(),
	quantityFactor: z.string().nullable(),
	amountPerShare: z.string().nullable(),
	rawText: z.string(),
	/** `nse`, `evidence` (an unexplained broker credit), `superadmin`, `user`. */
	source: z.string(),
	state: actionStateZod,
	stateReason: z.string().nullable(),
	confirmations: z.array(confirmationZod),
	counterpart: shareRefZod.nullable(),
	costFraction: z.string().nullable(),
	/** Accounts that held the share going into the ex-date. */
	accountsHolding: z.number().int(),
	reviewedBy: z.string().nullable(),
	reviewedAt: z.number().nullable(),
	reviewNote: z.string().nullable(),
});
export type ReviewItem = z.infer<typeof reviewItemZod>;

export const reviewListInputZod = z.object({
	state: z.enum(["review", "applies", "rejected", "info", "all"]).default("review"),
	search: z.string().trim().max(60).optional(),
	limit: z.number().int().min(1).max(200).default(100),
});

const termsZod = z.object({
	actionType: holdingActionZod,
	exDate: z.iso.date(),
	/** Shares (of the counterpart, for a merger or demerger) per share held. 0 for an extinguishment. */
	quantityFactor: z.number().min(0).max(100_000),
	counterpartInstrumentId: z.string().optional(),
	/** Demerger: the share of cost that moves to the counterpart. */
	costFraction: z.number().min(0).max(1).optional(),
	/** What the superadmin read: the filing, the scheme, the exchange circular. */
	note: z.string().trim().min(3).max(1000),
});

const withCounterpart = <T extends z.infer<typeof termsZod>>(terms: T, ctx: z.RefinementCtx) => {
	const cancelled = terms.actionType === "extinguishment";
	if (cancelled !== (terms.quantityFactor === 0))
		ctx.addIssue({
			code: "custom",
			path: ["quantityFactor"],
			message: cancelled ? "Shares cancelled become none: 0." : "Say what one share becomes.",
		});
	const needs = terms.actionType === "merger" || terms.actionType === "demerger";
	if (needs && !terms.counterpartInstrumentId)
		ctx.addIssue({ code: "custom", path: ["counterpartInstrumentId"], message: "Say which company it becomes." });
	if (terms.actionType === "demerger" && terms.costFraction === undefined)
		ctx.addIssue({ code: "custom", path: ["costFraction"], message: "Say what share of the cost moves to it." });
};

/** A superadmin's decision on an action waiting for review. */
export const reviewDecisionZod = z.discriminatedUnion("verdict", [
	termsZod.extend({ verdict: z.literal("applies"), actionId: z.string() }).superRefine(withCounterpart),
	z.object({ verdict: z.literal("rejected"), actionId: z.string(), note: z.string().trim().min(3).max(1000) }),
	z.object({ verdict: z.literal("info"), actionId: z.string(), note: z.string().trim().min(3).max(1000) }),
]);
export type ReviewDecision = z.infer<typeof reviewDecisionZod>;

/** An action the exchange's feed does not have (a BSE-only share, a merger), entered by a superadmin. */
export const newActionZod = termsZod.extend({ instrumentId: z.string() }).superRefine(withCounterpart);
export type NewAction = z.infer<typeof newActionZod>;

export type ShareRef = z.infer<typeof shareRefZod>;
export { shareRefZod };

/** Shares a superadmin can pick (a merger's company): known to Kosh (`id`), or only listed so far (`id` null). */
export const shareSearchInputZod = z.object({ text: z.string().trim().min(2).max(60) });
export const shareChoiceZod = shareRefZod.extend({
	id: z.string().nullable(),
	isin: z.string(),
	exchanges: z.array(z.enum(["NSE", "BSE"])),
});
export type ShareChoice = z.infer<typeof shareChoiceZod>;
