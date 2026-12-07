import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { IconChevronDown, IconClose } from "@connected-repo/ui-mui/kosh/icons";
import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { PERIODS, type Period } from "@connected-repo/zod-schemas/kosh/money.zod";
import { VIEW_KINDS, type ViewKind } from "@connected-repo/zod-schemas/users/view.zod";
import { VIEW } from "@frontend/copy/view.copy";
import { useState } from "react";
import { useSetView, useView } from "../view.queries";
import { BaselineDialog } from "./BaselineDialog";

/**
 * The header of every money page: over what time, compared with what, and
 * which kinds count. One setting for the whole app, kept with the login, so
 * no page has its own.
 */
export const ViewBar = () => {
	const { view, baselines, isLoading } = useView();
	const { set } = useSetView();
	const [picking, setPicking] = useState(false);
	const main = baselines[0];

	const toggleKind = (kind: ViewKind) => {
		const on = view.kinds.includes(kind);
		// At least one kind always counts.
		if (on && view.kinds.length === 1) return;
		set({ kinds: on ? view.kinds.filter((k) => k !== kind) : VIEW_KINDS.filter((k) => k === kind || view.kinds.includes(k)) });
	};
	const some = !(view.kinds.includes("equity") && view.kinds.includes("commodity"));
	const note = view.kinds.length === 1 && view.kinds[0] === "fno"
		? VIEW.kinds.fnoOnly
		: some
			? VIEW.kinds.cashLeftOut
			: view.kinds.includes("fno")
				? VIEW.kinds.fnoAdded
				: null;

	return (
		<Box
			component="section"
			aria-label={VIEW.periodLabel}
			sx={{
				display: "flex",
				flexWrap: "wrap",
				alignItems: "center",
				gap: 1.5,
				mb: { xs: 2, md: 3 },
				opacity: isLoading ? 0.6 : 1,
			}}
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
	);
};
