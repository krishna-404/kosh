import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { IconChevronDown, IconClose } from "@connected-repo/ui-mui/kosh/icons";
import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import { PERIODS, type Period } from "@connected-repo/zod-schemas/kosh/money.zod";
import { fnoInReturn, VIEW_KINDS, type ViewKind } from "@connected-repo/zod-schemas/users/view.zod";
import { TOP_BAR_HEIGHT } from "@frontend/components/layout/PhoneBars";
import { TOP_INSET } from "@frontend/components/layout/top-inset";
import { VIEW } from "@frontend/copy/view.copy";
import { useEffect, useState } from "react";
import { useSetView, useView } from "../view.queries";
import { BaselineDialog } from "./BaselineDialog";
import { ViewLine } from "./ViewLine";

/** True once `marker` has scrolled up past `offset` pixels from the top. */
const useScrolledPast = (marker: HTMLElement | null, offset: number): boolean => {
	const [past, setPast] = useState(false);
	useEffect(() => {
		if (!marker || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < offset);
			},
			{ rootMargin: `-${offset}px 0px 0px 0px` },
		);
		observer.observe(marker);
		return () => observer.disconnect();
	}, [marker, offset]);
	return past;
};

/** What the kinds chosen mean for the figures, under the chips; null for the usual equity and commodity. */
const kindsNote = (kinds: readonly ViewKind[]): string | null => {
	const fno = kinds.includes("fno");
	if (fno && kinds.length === 1) return VIEW.kinds.fnoOnly;
	if (fnoInReturn(kinds)) return VIEW.kinds.fnoCounted;
	if (kinds.includes("equity") && kinds.includes("commodity")) return null;
	return fno ? VIEW.kinds.fnoApart : VIEW.kinds.cashLeftOut;
};

/**
 * The header of every money page: over what time, compared with what, and
 * which kinds count. One setting for the whole app, kept with the login, so
 * no page has its own. On a computer it stays at the top as the page
 * scrolls; on a phone it scrolls away and leaves one line in its place
 * (`ViewLine`), so the chips do not take the screen.
 */
export const ViewBar = () => {
	const { view, baselines, isLoading } = useView();
	const { set } = useSetView();
	const [picking, setPicking] = useState(false);
	const main = baselines[0];
	const theme = useTheme();
	const desktop = useMediaQuery(theme.breakpoints.up("md"));
	const [marker, setMarker] = useState<HTMLElement | null>(null);
	const past = useScrolledPast(marker, desktop ? 0 : TOP_BAR_HEIGHT);

	const toggleKind = (kind: ViewKind) => {
		const on = view.kinds.includes(kind);
		// At least one kind always counts.
		if (on && view.kinds.length === 1) return;
		set({ kinds: on ? view.kinds.filter((k) => k !== kind) : VIEW_KINDS.filter((k) => k === kind || view.kinds.includes(k)) });
	};
	const note = kindsNote(view.kinds);

	return (
		<>
		<Box
			component="section"
			aria-label={VIEW.periodLabel}
			sx={(t) => ({
				display: "flex",
				flexWrap: "wrap",
				alignItems: "center",
				gap: 1.5,
				mb: { xs: 2, md: 3 },
				opacity: isLoading ? 0.6 : 1,
				[t.breakpoints.up("md")]: {
					position: "sticky",
					top: TOP_INSET,
					zIndex: t.zIndex.appBar,
					// Across the page's side padding, so what scrolls under it is hidden.
					mx: -5,
					px: 5,
					mt: -1.5,
					py: 1.5,
					bgcolor: t.vars.palette.background.default,
					borderBottom: `1px solid ${past ? t.vars.palette.kosh.line : "transparent"}`,
				},
			})}
		>
			{view.range ? (
				<Button
					variant="outlined"
					size="small"
					endIcon={<IconClose />}
					aria-label={VIEW.clearRange}
					onClick={() => set({ range: null })}
				>
					{VIEW.range(formatDate(view.range.from), formatDate(view.range.to))}
				</Button>
			) : (
				<Box sx={{ maxWidth: "100%", overflowX: "auto", scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
					<Segmented<Period>
						ariaLabel={VIEW.periodLabel}
						size="sm"
						value={view.period}
						onChange={(period) => set({ period, range: null })}
						options={PERIODS.map((p) => ({ value: p, label: VIEW.chip[p] }))}
					/>
				</Box>
			)}

			<Button
				variant="outlined"
				size="small"
				endIcon={<IconChevronDown />}
				onClick={() => setPicking(true)}
				aria-haspopup="dialog"
			>
				<Typography component="span" variant="caption" sx={{ color: "text.secondary", mr: 0.75 }}>
					{VIEW.baselines.label}
				</Typography>
				{main ? VIEW.baselines.button(main.name, baselines.length - 1) : "…"}
			</Button>

			<FilterChips<ViewKind>
				ariaLabel={VIEW.kinds.label}
				showCheck
				value={view.kinds}
				onChange={toggleKind}
				options={VIEW_KINDS.map((k) => ({ value: k, label: VIEW.kinds.name[k] }))}
			/>
			{note && (
				<Typography variant="caption" sx={{ color: "text.secondary", flexBasis: { xs: "100%", md: "auto" } }}>
					{note}
				</Typography>
			)}

			<BaselineDialog open={picking} onClose={() => setPicking(false)} />
		</Box>
		<Box ref={setMarker} aria-hidden sx={{ height: 0 }} />
		{!desktop && <ViewLine shown={past} />}
		</>
	);
};
