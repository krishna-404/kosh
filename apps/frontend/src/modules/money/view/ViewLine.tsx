import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { VIEW_KINDS } from "@connected-repo/zod-schemas/users/view.zod";
import { TOP_BAR_HEIGHT } from "@frontend/components/layout/PhoneBars";
import { TOP_INSET } from "@frontend/components/layout/top-inset";
import { VIEW } from "@frontend/copy/view.copy";
import { useView } from "../view.queries";

/**
 * The header in one line, pinned under the phone's app bar once the header
 * has scrolled away, so the period is always in sight without the chips
 * taking the screen. A tap goes back up to the header.
 */
export const ViewLine = ({ shown }: { shown: boolean }) => {
	const { view, baselines } = useView();
	const main = baselines[0];
	const when = view.range ? VIEW.range(formatDate(view.range.from), formatDate(view.range.to)) : VIEW.chip[view.period];
	const kinds = VIEW_KINDS.filter((k) => view.kinds.includes(k))
		.map((k) => VIEW.kinds.name[k])
		.join(", ");

	return (
		<ButtonBase
			aria-label={VIEW.lineAction}
			aria-hidden={!shown}
			tabIndex={shown ? 0 : -1}
			onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
			sx={(theme) => ({
				position: "fixed",
				left: 0,
				right: 0,
				top: `calc(${TOP_INSET} + ${TOP_BAR_HEIGHT}px)`,
				zIndex: theme.zIndex.appBar - 1,
				height: 34,
				px: 2,
				gap: 0.5,
				justifyContent: "flex-start",
				bgcolor: theme.vars.palette.kosh.surface,
				borderBottom: `1px solid ${theme.vars.palette.kosh.line}`,
				transform: shown ? "none" : "translateY(-100%)",
				opacity: shown ? 1 : 0,
				pointerEvents: shown ? "auto" : "none",
				transition: "transform 150ms ease, opacity 150ms ease",
			})}
		>
			<Typography variant="caption" noWrap sx={{ color: "text.secondary", minWidth: 0 }}>
				{VIEW.line(when, main ? VIEW.baselines.button(main.name, baselines.length - 1) : "…", kinds)}
			</Typography>
			<IconChevronDown fontSize="small" sx={{ color: "text.secondary", flex: "none" }} />
		</ButtonBase>
	);
};
