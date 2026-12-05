import { formatDate } from "@connected-repo/ui-mui/format/date";
import {
	HOLDING_ACTIONS,
	type HoldingAction,
	type NewAction,
	type ReviewItem,
	type ShareRef,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { kindWord, REVIEW } from "@frontend/copy/corporate_actions.copy";
import { isDay } from "@frontend/modules/account/fees/fees.utils";
import { formatQuantity } from "@frontend/modules/account/statements/statements.utils";

/**
 * The thinking behind the review desk that needs no React: an action's
 * ratio in words, and the terms form as the server takes it. Unit tested in
 * `review.utils.test.ts`.
 */

/** The desk's filter, in the order of its chips. `review` is "Waiting". */
export const REVIEW_FILTERS = ["review", "applies", "rejected", "info", "all"] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

/** Searches the server takes: two characters or more (and it counts every call). */
export const MIN_SEARCH = 2;
export const searchable = (text: string): string | undefined => {
	const trimmed = text.trim();
	return trimmed.length >= MIN_SEARCH ? trimmed : undefined;
};

/** Whether the server refused because the caller is not one of Kosh's reviewers. */
export const isRefused = (error: unknown): boolean =>
	typeof error === "object" && error !== null && "status" in error && error.status === 403;

/** The kind as the form takes it — "" for one an action cannot apply as (a broker's credit, a dividend). */
export const holdingKindOf = (actionType: string): HoldingAction | "" =>
	HOLDING_ACTIONS.find((kind) => kind === actionType) ?? "";

/** A merger or demerger names the other company. */
export const needsCounterpart = (kind: string): boolean => kind === "merger" || kind === "demerger";

/** Shares cancelled for nothing: no ratio to type, every share becomes none. */
export const cancelsShares = (kind: string): boolean => kind === "extinguishment";

/** The most shares one share can become that the server takes. */
const MAX_FACTOR = 100_000;

/** A typed "one share becomes": a number above zero the server takes, or null. */
export const parseFactor = (text: string): number | null => {
	const trimmed = text.trim();
	const n = Number(trimmed);
	return trimmed !== "" && Number.isFinite(n) && n > 0 && n <= MAX_FACTOR ? n : null;
};

/** A typed percentage of the cost ("35") as the fraction the server takes (0.35), or null. */
export const parseCostPercent = (text: string): number | null => {
	const trimmed = text.trim();
	const n = Number(trimmed);
	return trimmed !== "" && Number.isFinite(n) && n >= 0 && n <= 100 ? n / 100 : null;
};

/** A fraction from the server ("0.35") as the percentage typed in the form ("35"). */
export const costPercentText = (fraction: string | null): string => {
	if (fraction === null) return "";
	const n = Number(fraction) * 100;
	return Number.isFinite(n) ? String(Math.round(n * 10_000) / 10_000) : "";
};

/**
 * The ratio in words: "1 share becomes 2", "10 shares become 1",
 * "1 share becomes 0.5 BETAX" (a merger), "1 share stays, plus 0.2 NEWCO" (a demerger).
 */
export const factorWords = (
	factor: number | null,
	actionType: string,
	counterpart: string | null = null,
): string => {
	if (actionType === "extinguishment") return REVIEW.cancelled;
	if (factor === null || !(factor > 0)) return REVIEW.ratioUnknown;
	const after = formatQuantity(factor);
	if (actionType === "merger")
		return REVIEW.oneBecomesOf(after, counterpart ?? REVIEW.otherCompany);
	if (actionType === "demerger")
		return REVIEW.oneStaysPlus(after, counterpart ?? REVIEW.newCompany);
	const inverse = 1 / factor;
	if (factor < 1 && Math.abs(inverse - Math.round(inverse)) < 1e-9)
		return REVIEW.manyBecomeOne(formatQuantity(Math.round(inverse)));
	return REVIEW.oneBecomes(after);
};

/** One line naming an action, for a dialog's heading: "Bonus · Ex-date 3 Jun 2024 · “Bonus 1:1”". */
export const itemHeadline = (item: Pick<ReviewItem, "actionType" | "exDate" | "rawText">): string =>
	[
		kindWord(item.actionType),
		REVIEW.exDate(formatDate(item.exDate)),
		REVIEW.quoted(item.rawText),
	].join(" · ");

/** The factor a review item carries, as a number (null when the ratio is not known). */
export const itemFactor = (item: Pick<ReviewItem, "quantityFactor">): number | null => {
	if (item.quantityFactor === null) return null;
	const n = Number(item.quantityFactor);
	return Number.isFinite(n) ? n : null;
};

// ─── The terms of an action ─────────────────────────────────────────────

/** The terms a reviewer gives, as typed. */
export interface TermsForm {
	/** The share the action is on: the item's own, or chosen for a new action. */
	share: ShareRef | null;
	actionType: HoldingAction | "";
	exDate: string;
	/** "One share becomes" — of the other company, for a merger or demerger. */
	factor: string;
	counterpart: ShareRef | null;
	/** Demerger: the percentage of the cost that moves to the new company. */
	costPercent: string;
	note: string;
}
export type TermsField = keyof TermsForm;
export type TermsProblems = Partial<Record<TermsField, string>>;

/** The terms both a decision and a new action carry. */
export type Terms = Omit<NewAction, "instrumentId">;

const EMPTY_FORM: TermsForm = {
	share: null,
	actionType: "",
	exDate: "",
	factor: "",
	counterpart: null,
	costPercent: "",
	note: "",
};

/** What the form starts from: the item's terms as Kosh has them, or nothing for a new action. */
export const termsFormFrom = (item: ReviewItem | null): TermsForm => {
	if (!item) return EMPTY_FORM;
	// A ratio not yet agreed on may still be pointed to by a source (a broker's credit).
	const pointed = item.confirmations.flatMap((c) =>
		typeof c.factor === "number" ? [c.factor] : [],
	)[0];
	return {
		share: item.share,
		actionType: holdingKindOf(item.actionType),
		exDate: item.exDate,
		factor: item.quantityFactor ?? (pointed === undefined ? "" : String(pointed)),
		counterpart: item.counterpart,
		costPercent: costPercentText(item.costFraction),
		note: item.reviewNote ?? "",
	};
};

/** A reviewer's note: what they read. Null when it will do. */
export const noteProblem = (note: string): string | null => {
	const trimmed = note.trim();
	if (trimmed.length < 3) return REVIEW.terms.problems.note;
	if (trimmed.length > 1000) return REVIEW.terms.problems.noteLong;
	return null;
};

/**
 * The form as the server takes it — only the fields its kind needs — with
 * the share it is on; or the words to put under each field that cannot be
 * sent as typed.
 */
export const termsFrom = (
	form: TermsForm,
): { ok: true; share: ShareRef; terms: Terms } | { ok: false; problems: TermsProblems } => {
	const words = REVIEW.terms.problems;
	const problems: TermsProblems = {};
	const factor = cancelsShares(form.actionType) ? 0 : parseFactor(form.factor);
	const withCounterpart = needsCounterpart(form.actionType);
	const cost = form.actionType === "demerger" ? parseCostPercent(form.costPercent) : null;
	const note = noteProblem(form.note);

	if (!form.share) problems.share = words.share;
	if (form.actionType === "") problems.actionType = words.kind;
	if (!isDay(form.exDate)) problems.exDate = words.exDate;
	if (factor === null) problems.factor = words.factor;
	if (withCounterpart && !form.counterpart) problems.counterpart = words.counterpart;
	else if (withCounterpart && form.counterpart?.id === form.share?.id)
		problems.counterpart = words.counterpartSame;
	if (form.actionType === "demerger" && cost === null) problems.costPercent = words.cost;
	if (note) problems.note = note;

	if (Object.keys(problems).length > 0 || !form.share || form.actionType === "" || factor === null)
		return { ok: false, problems };
	return {
		ok: true,
		share: form.share,
		terms: {
			actionType: form.actionType,
			exDate: form.exDate,
			quantityFactor: factor,
			note: form.note.trim(),
			...(withCounterpart && form.counterpart
				? { counterpartInstrumentId: form.counterpart.id }
				: {}),
			...(cost === null ? {} : { costFraction: cost }),
		},
	};
};
