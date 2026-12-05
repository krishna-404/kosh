import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { paiseShown, readGap } from "../dividends.utils";

type Recorded = Pick<
	Dividend,
	"state" | "receivedAmount" | "receivedOn" | "bankReference" | "difference"
>;

/**
 * What reached the bank, under a dividend that has it recorded: the amount,
 * the day, the bank's reference, and — when it differs from what was
 * announced — by how much, in a tag to follow up (not an error: tax
 * deducted at source shows here). Nothing at all while nothing is recorded.
 */
export const ReceiptLine = ({ dividend }: { dividend: Recorded }) => {
	if (dividend.state !== "received" || dividend.receivedAmount === null) return null;
	const gap = readGap(dividend.difference);
	const words = [
		dividend.receivedOn
			? D.receipt.arrived(formatDate(dividend.receivedOn))
			: D.receipt.arrivedNoDay,
		...(dividend.bankReference ? [D.receipt.reference(dividend.bankReference)] : []),
	].join(" · ");

	return (
		<Box
			sx={{
				gridArea: "receipt",
				display: "flex",
				flexWrap: "wrap",
				alignItems: "center",
				columnGap: 1,
				rowGap: 0.5,
				mt: 0.5,
				minWidth: 0,
			}}
		>
			<Typography variant="caption" component="span" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
				<Money
					value={dividend.receivedAmount}
					decimals={paiseShown(dividend.receivedAmount)}
					sx={{ fontWeight: 600, color: "text.primary" }}
				/>
				{` ${words}`}
			</Typography>
			{gap && (
				<Tag tone="pending">
					<Money value={gap.amount} decimals={paiseShown(gap.amount)} />
					{` ${gap.less ? D.receipt.less : D.receipt.more}`}
				</Tag>
			)}
		</Box>
	);
};
