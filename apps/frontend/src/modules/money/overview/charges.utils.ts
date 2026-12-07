import type { BarColor } from "@connected-repo/ui-mui/kosh/Bars";
import type { ChargeKind, Charges } from "@connected-repo/zod-schemas/kosh/charges.zod";

/** Each side's colour, the same on the card's bar and in the full breakdown. */
export const LAW_COLOR: BarColor = "alt";
export const CUT_COLOR: BarColor = "sun";

/**
 * The charges a person can do something about: what the broker sets
 * (brokerage, DP charges, the demat account's yearly fee) and the odd
 * charges on its bills. Every other kind — STT, stamp duty, GST, the
 * exchange's and SEBI's fees — is set by law or by the exchange, the same at
 * every broker. The one place each kind is put on a side.
 */
const CUT_KINDS = ["brokerage", "dp_charge", "amc", "other"] as const satisfies readonly ChargeKind[];
type CutKind = (typeof CUT_KINDS)[number];

const isCut = (kind: ChargeKind): kind is CutKind => (CUT_KINDS as readonly ChargeKind[]).includes(kind);

type ChargeAmount = Charges["kinds"][number];

interface ChargeSide {
	total: number;
	/** Some part of it was worked out from the rates, not listed by the broker. */
	worked: boolean;
}

interface ChargesSplit {
	law: ChargeSide;
	cut: ChargeSide & {
		/** The cuttable kinds that cost anything, most first. */
		kinds: (ChargeAmount & { kind: CutKind })[];
	};
}

/** Below half a paisa is nothing. */
const SOMETHING = 0.005;

/** The period's charges, split into what is set by law and what is the person's to cut. */
export const splitCharges = (kinds: readonly ChargeAmount[]): ChargesSplit => {
	const split: ChargesSplit = { law: { total: 0, worked: false }, cut: { total: 0, worked: false, kinds: [] } };
	for (const k of kinds) {
		const amount = Number(k.amount);
		if (isCut(k.kind)) {
			split.cut.total += amount;
			split.cut.worked ||= k.worked;
			if (amount >= SOMETHING) split.cut.kinds.push({ ...k, kind: k.kind });
		} else {
			split.law.total += amount;
			split.law.worked ||= k.worked;
		}
	}
	split.cut.kinds.sort((a, b) => Number(b.amount) - Number(a.amount));
	return split;
};
