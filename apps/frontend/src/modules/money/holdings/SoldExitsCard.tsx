import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { SOLD } from "@frontend/copy/sold.copy";
import { LeftOut } from "./SoldCardParts";

type Exits = Sold["total"]["exits"];

/** One side: the rupees made or lost, in the colour of its news, and how many scripts. */
const Side = ({ tone, amount, words }: { tone: "pos" | "neg"; amount: string; words: string }) => (
	<Box sx={{ minWidth: 0 }}>
		<Typography
			variant="h2"
			component="p"
			sx={(theme) => ({ m: 0, color: theme.vars.palette.kosh[tone] })}
		>
			<Money value={tone === "pos" ? Number(amount) : -Number(amount)} sign="always" notation="compact" />
		</Typography>
		<Typography variant="body2" component="p" sx={{ m: 0, mt: 0.25, color: "text.primary", fontWeight: 600 }}>
			{words}
		</Typography>
	</Box>
);

/**
 * The plainest question about the sales: which made money and which lost it,
 * each side added up — what they brought in, with dividends, less what was
 * paid.
 */
export const SoldExitsCard = ({ exits }: { exits: Exits }) => (
	<SectionCard title={SOLD.exits.title}>
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
				gap: 2,
			}}
		>
			<Side tone="pos" amount={exits.profit.amount} words={SOLD.exits.profit(exits.profit.count)} />
			<Side tone="neg" amount={exits.loss.amount} words={SOLD.exits.loss(exits.loss.count)} />
		</Box>
		<LeftOut>
			{SOLD.exits.note}
			{exits.unknown > 0 && ` ${SOLD.exits.unknown(exits.unknown)}`}
		</LeftOut>
	</SectionCard>
);
