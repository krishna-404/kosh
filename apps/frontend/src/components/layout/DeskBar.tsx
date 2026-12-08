import { Box } from "@connected-repo/ui-mui/layout/Box";
import { type ReactNode, useState } from "react";
import { TOP_INSET } from "./top-inset";
import { useScrolledPast } from "./use-scrolled-past";

interface DeskBarProps {
	/** Where a page puts its Back (the shell's `leading` slot on a computer). */
	leadingRef: (element: HTMLElement | null) => void;
	/** The header of a money page (`ViewBar`); nothing on other pages. */
	children?: ReactNode;
}

/**
 * On a computer, the bar at the top of every page, which stays as the page
 * scrolls: Back at its left whenever there is somewhere to go back to, and
 * on a money page the header beside it. With neither it takes no room.
 */
export const DeskBar = ({ leadingRef, children }: DeskBarProps) => {
	const [marker, setMarker] = useState<HTMLElement | null>(null);
	const past = useScrolledPast(marker, 0);
	return (
		<>
			<Box
				sx={(t) => ({
					position: "sticky",
					top: TOP_INSET,
					zIndex: t.zIndex.appBar,
					display: "flex",
					alignItems: "center",
					gap: 1.5,
					// Across the page's side padding, so what scrolls under it is hidden.
					mx: -5,
					px: 5,
					mt: -1.5,
					py: 1.5,
					mb: 3,
					bgcolor: t.vars.palette.background.default,
					borderBottom: `1px solid ${past ? t.vars.palette.kosh.line : "transparent"}`,
					// No Back and no header: no bar.
					"&:has(> [data-leading]:empty:last-child)": { display: "none" },
				})}
			>
				<Box
					ref={leadingRef}
					data-leading
					sx={{ display: "flex", flex: "none", ml: -1, "&:empty": { display: "none" } }}
				/>
				{children && <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>}
			</Box>
			<Box ref={setMarker} aria-hidden sx={{ height: 0 }} />
		</>
	);
};
