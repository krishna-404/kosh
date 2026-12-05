import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { CircularProgress } from "@connected-repo/ui-mui/feedback/CircularProgress";
import { LinearProgress } from "@connected-repo/ui-mui/feedback/LinearProgress";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconCheck } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SyncProgress } from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { ConnectionWords } from "@frontend/copy/connections.copy";
import { useEffect, useState } from "react";
import {
	elapsedParts,
	isStalled,
	type SyncChecklistItem,
	spanEnds,
	stepFraction,
	syncChecklist,
	windowWords,
} from "../connections.utils";

/** The clock, once a second, for the time taken and the stall check. */
const useNow = (everyMs: number): number => {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = window.setInterval(() => setNow(Date.now()), everyMs);
		return () => window.clearInterval(id);
	}, [everyMs]);
	return now;
};

/** One step of the checklist. Its state is a mark with a name, never colour alone. */
const StepRow = ({
	item,
	words,
}: {
	item: SyncChecklistItem;
	words: ConnectionWords["progress"];
}) => (
	<Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1.25, minHeight: 28 }}>
		<Box
			role="img"
			aria-label={words.states[item.state]}
			sx={(theme) => ({
				display: "grid",
				placeItems: "center",
				width: 20,
				height: 20,
				flex: "none",
				color:
					item.state === "to_come"
						? theme.vars.palette.kosh.ink3
						: theme.vars.palette.kosh.accentText,
				"& svg": { fontSize: 19 },
			})}
		>
			{item.state === "done" ? (
				<IconCheck />
			) : item.state === "now" ? (
				<CircularProgress size={15} thickness={5} color="inherit" aria-hidden />
			) : (
				<Box
					sx={(theme) => ({
						width: 12,
						height: 12,
						borderRadius: "50%",
						border: `2px solid ${theme.vars.palette.kosh.line2}`,
					})}
				/>
			)}
		</Box>
		<Box
			sx={{
				flex: 1,
				minWidth: 0,
				display: "flex",
				flexWrap: "wrap",
				columnGap: 1.5,
				alignItems: "baseline",
			}}
		>
			<Typography
				component="span"
				sx={{
					flex: 1,
					fontWeight: item.state === "now" ? 700 : 500,
					color: item.state === "to_come" ? "text.secondary" : "text.primary",
				}}
			>
				{words.steps[item.step]}
			</Typography>
			{item.found !== null && item.step !== "saving" && (
				<Typography variant="body2" component="span" sx={{ color: "text.secondary" }}>
					{words.found(item.step, item.found, item.state === "now")}
				</Typography>
			)}
		</Box>
	</Box>
);

/**
 * A sync as it runs, in detail: what it is reading now (and which stretch of
 * days, of how many), a bar where that can be measured, the four steps as a
 * checklist with what each has found, the span the sync covers and the time
 * it has taken — and a calm note when it has stopped moving for a while.
 * `progress` is null before the server's first report.
 */
export const SyncProgressPanel = ({
	progress,
	words,
}: {
	progress: SyncProgress | null;
	words: ConnectionWords;
}) => {
	const now = useNow(1_000);
	const P = words.progress;
	const reading = progress ? windowWords(progress) : null;
	const fraction = stepFraction(progress);
	const headline = progress
		? P.reading(progress.step, reading ? P.span(reading.span) : null, reading?.place ?? null)
		: P.starting;

	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1.75 }}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
				<Typography role="status" sx={{ fontWeight: 600 }}>
					{headline}
				</Typography>
				{fraction === null ? (
					<LinearProgress aria-label={P.barLabel} />
				) : (
					<LinearProgress variant="determinate" value={fraction * 100} aria-label={P.barLabel} />
				)}
				{progress && (
					<Typography variant="body2" sx={{ color: "text.secondary" }}>
						{P.covering(
							P.span(spanEnds(progress, progress.to)),
							P.took(elapsedParts(progress.startedAt, now)),
						)}
					</Typography>
				)}
			</Box>
			<Box
				component="ul"
				sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 0.5 }}
			>
				{syncChecklist(progress).map((item) => (
					<StepRow key={item.step} item={item} words={P} />
				))}
			</Box>
			{isStalled(progress, now) && (
				<Banner tone="info" calm>
					{P.stalled}
				</Banner>
			)}
		</Box>
	);
};
