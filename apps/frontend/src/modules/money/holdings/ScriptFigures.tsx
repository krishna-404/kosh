import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { HOLDINGS, SCRIPT } from "@frontend/copy/holdings.copy";
import { INFO } from "@frontend/copy/info.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import { priceWords, quantityWords, returnOf, standingOf } from "./holdings.utils";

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
 * its return in total. Its yearly rate (XIRR) stands apart, named as one.
 */
export const ScriptFigures = ({ holding, buys, sells, when }: ScriptFiguresProps) => {
	const quantity = quantityWords(holding.quantity);
	const rate = returnOf(holding);
	const rateHint =
		holding.since === null ? HOLDINGS.notHeldThen : rate === null ? HOLDINGS.noReturn : SCRIPT.inTotal(when);
	const yearlyHint =
		holding.since === null
			? HOLDINGS.notHeldThen
			: holding.xirr === null
				? SCRIPT.noXirr
				: when === null
					? SCRIPT.aYear
					: SCRIPT.aYearSince(when);
	return (
		<SectionCard>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "1.5fr repeat(4, minmax(0, 1fr))" },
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
							{SCRIPT.returns}
							<Explain {...INFO.windowChange} />
						</>
					}
					value={
						<Percent
							value={rate}
							sign="always"
							tone={rate !== null && rate < 0 ? "neg" : standingOf(holding) === "ahead" ? "pos" : "plain"}
						/>
					}
					hint={rateHint}
				/>
				<Stat
					label={
						<>
							{SCRIPT.xirr}
							<Explain {...INFO.xirr} />
						</>
					}
					value={<Percent value={holding.xirr} />}
					hint={yearlyHint}
				/>
			</Box>
		</SectionCard>
	);
};
