import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { HOLDINGS, SCRIPT } from "@frontend/copy/holdings.copy";
import { INFO } from "@frontend/copy/info.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import { isChange, priceWords, quantityWords, returnOf, standingOf } from "./holdings.utils";

interface ScriptFiguresProps {
	holding: Holding;
	buys: number;
	sells: number;
	/** Since when its figures are ("since 7 Dec 2025"); null over all its history. */
	when: string | null;
}

/**
 * One script's own figures: what it is worth (how many, at what price, as of
 * which day), and over the header's period what went in, what it gained, and
 * its return — a year, or over a short period its change in total.
 */
export const ScriptFigures = ({ holding, buys, sells, when }: ScriptFiguresProps) => {
	const quantity = quantityWords(holding.quantity);
	const rate = returnOf(holding);
	const change = isChange(holding);
	const rateHint =
		holding.since === null
			? HOLDINGS.notHeldThen
			: rate === null
				? SCRIPT.noReturn
			: change
				? SCRIPT.inTotal(when)
				: when === null
					? SCRIPT.aYear
					: SCRIPT.aYearSince(when);
	return (
		<SectionCard>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "1.5fr repeat(3, minmax(0, 1fr))" },
					columnGap: 2,
					rowGap: 2.5,
					alignItems: "start",
				}}
			>
				<Stat
					size="lg"
					label={SCRIPT.valueToday}
					value={<Money value={holding.value} figure />}
					hint={
						holding.sold ? (
							SCRIPT.soldOut
						) : holding.price === null ? (
							<>
								{SCRIPT.heldQuantity(quantity)}
								<Box component="span" sx={{ display: "block" }}>
									{SCRIPT.lastPaid}
								</Box>
							</>
						) : (
							<>
								{SCRIPT.quantityAt(quantity, priceWords(holding.price))}
								{holding.priceDate && (
									<Box component="span" sx={{ display: "block" }}>
										{SCRIPT.priceOf(formatDate(holding.priceDate))}
									</Box>
								)}
							</>
						)
					}
					sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }}
				/>
				{/* Over a period, what it was worth at the start counts as money in, beside the buys. */}
				<Stat
					label={when === null ? SCRIPT.invested : SCRIPT.moneyIn}
					value={<Money value={holding.invested} />}
					hint={
						when !== null
							? SCRIPT.moneyInHint(when)
							: buys + sells > 0
								? SCRIPT.trades(buys, sells)
								: undefined
					}
				/>
				<Stat
					label={SCRIPT.gain}
					value={<Money value={holding.gain} sign="always" tone="auto" />}
					hint={when === null ? SCRIPT.gainHint : SCRIPT.gainSince(when)}
				/>
				<Stat
					label={
						<>
							{change ? SCRIPT.change : SCRIPT.returns}
							<Explain {...(change ? INFO.windowChange : INFO.xirr)} />
						</>
					}
					value={
						<Percent
							value={rate}
							sign={change ? "always" : "auto"}
							tone={rate !== null && rate < 0 ? "neg" : standingOf(holding) === "ahead" ? "pos" : "plain"}
						/>
					}
					hint={rateHint}
				/>
			</Box>
		</SectionCard>
	);
};
