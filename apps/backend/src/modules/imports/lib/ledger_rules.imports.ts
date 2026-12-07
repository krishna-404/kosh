import { ledgerClassifierFor } from "@connected-repo/broker-parsers/ledger-classifiers";
import type {
	LedgerClassification,
	LedgerLine,
} from "@connected-repo/broker-parsers/rows";
import type { Classify } from "../services/ledger.imports.service";

/** A broker's rules, keeping only what they are sure of: the rest becomes a question. */
export const sureOnly =
	<TLine extends LedgerLine>(
		read: (line: TLine) => LedgerClassification,
	): Classify<TLine> =>
	(line) => {
		const guess = read(line);
		return {
			classification: guess.confidence === "high" ? guess.classification : null,
			rule: guess.rule,
		};
	};

/** The rule for an account's ledger lines, by its broker; null where lines come only in Kosh's own layout. */
export const ledgerRuleFor = (broker: string): Classify<LedgerLine> | null => {
	const read = ledgerClassifierFor(broker);
	return read ? sureOnly(read) : null;
};
