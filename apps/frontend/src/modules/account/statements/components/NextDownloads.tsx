import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { IconDownload, IconInfo } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import type { PlanStep } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { HISTORY } from "@frontend/copy/history.copy";
import { datesKeptWords, type StepWords, stepWords } from "../plan.utils";

/** One file to download: its name and dates, where the broker keeps it, and why. */
const Step = ({ words }: { words: StepWords }) => (
	<Box component="li" sx={{ display: "flex", alignItems: "flex-start", gap: 1.25 }}>
		<Box
			aria-hidden
			sx={(theme) => ({
				display: "grid",
				pt: "1px",
				color: words.optional ? theme.vars.palette.kosh.ink3 : theme.vars.palette.kosh.sunText,
				"& svg": { fontSize: 19 },
			})}
		>
			{words.optional ? <IconInfo /> : <IconDownload />}
		</Box>
		<Box sx={{ minWidth: 0 }}>
			<Typography component="div" sx={{ fontWeight: words.optional ? 500 : 700 }}>
				{words.title}
			</Typography>
			{words.dates && (
				<Typography variant="body2" component="div">
					{words.dates}
				</Typography>
			)}
			{words.where && (
				<Typography variant="body2" component="div" sx={{ color: "text.primary" }}>
					{words.where}
				</Typography>
			)}
			<Typography variant="caption" component="div">
				{words.why}
			</Typography>
		</Box>
	</Box>
);

const list = { m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 1.5 } as const;

interface NextDownloadsProps {
	steps: PlanStep[];
	broker: Broker | null;
	/** Show the optional files too. */
	withOptional: boolean;
	/** At most this many needed files. */
	atMost?: number;
	/** The heading over the needed files; "Download next" when not given. */
	title?: string;
	/** Say under the list what the broker's site does with dates (off where it is said already). */
	datesNote?: boolean;
}

/**
 * Exactly which files to download next, oldest first, each naming the dates
 * and where the broker's site keeps it; the optional ones after. Nothing
 * when there is nothing to download.
 */
export const NextDownloads = ({ steps, broker, withOptional, atMost, title, datesNote = true }: NextDownloadsProps) => {
	const needed = steps
		.filter((step) => !step.optional)
		.slice(0, atMost)
		.map((step) => stepWords(step, broker));
	const optional = withOptional ? steps.filter((step) => step.optional).map((step) => stepWords(step, broker)) : [];
	if (needed.length === 0 && optional.length === 0) return null;
	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
			{needed.length > 0 && (
				<>
					<Typography variant="subtitle2" component="h3">
						{title ?? HISTORY.nextTitle}
					</Typography>
					<Box component="ol" sx={list}>
						{needed.map((words) => (
							<Step key={words.key} words={words} />
						))}
					</Box>
					{datesNote && (
						<Typography variant="caption" component="p" sx={{ m: 0 }}>
							{datesKeptWords(broker)}
						</Typography>
					)}
				</>
			)}
			{optional.length > 0 && (
				<>
					<Typography variant="subtitle2" component="h3">
						{HISTORY.alsoTitle}
					</Typography>
					<Box component="ul" sx={list}>
						{optional.map((words) => (
							<Step key={words.key} words={words} />
						))}
					</Box>
				</>
			)}
		</Box>
	);
};
