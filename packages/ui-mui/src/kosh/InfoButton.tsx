import Box from "@mui/material/Box";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { type ReactNode, useId, useState } from "react";
import { radii } from "../theme/tokens";
import { IconClose, IconInfo } from "./icons";
import { useBackCloses } from "./use-back-closes";

interface InfoButtonProps {
	/** What the button says to a screen reader: "What is XIRR?". */
	label: string;
	/** The thing being explained, as the heading of the note ("XIRR"). */
	title: ReactNode;
	/** What it is, then any `InfoPart`s: an example, how it is worked out. */
	children: ReactNode;
	sx?: SxProps<Theme>;
}

const DRAWER_WIDTH = 420;

/**
 * The ⓘ beside a figure or a word that needs explaining. Pressing it opens a
 * note about that one thing in a drawer: from the right on a wide screen,
 * from the bottom on a phone, with room for an example. Escape, Back, the ✕
 * or a tap outside closes it, and focus goes back to the button.
 *
 * Use it only where a person would ask "what is this?" — never on every label.
 */
export const InfoButton = ({ label, title, children, sx }: InfoButtonProps) => {
	const [open, setOpen] = useState(false);
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("sm"));
	const titleId = useId();
	const noteId = useId();
	const close = () => setOpen(false);
	// Back (the phone's, the browser's) closes the note instead of leaving the page.
	useBackCloses(open, close);

	return (
		<>
			<IconButton
				aria-label={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={open ? noteId : undefined}
				onClick={(event) => {
					// Inside a row that is itself a link, the ⓘ must not also follow the link.
					event.preventDefault();
					event.stopPropagation();
					setOpen(true);
				}}
				sx={[
					{
						// A small mark that keeps a full-size touch target without pushing its line apart.
						width: 28,
						height: 28,
						p: 0,
						my: -0.75,
						mx: 0.25,
						verticalAlign: "middle",
						// The colour of the words beside it, a little quieter: right on a card and on the deep hero alike.
						color: "inherit",
						opacity: 0.75,
						"& svg": { fontSize: 17 },
						"&::after": { content: '""', position: "absolute", inset: -8 },
						"&:hover, &:focus-visible": { opacity: 1 },
					},
					...(Array.isArray(sx) ? sx : [sx]),
				]}
			>
				<IconInfo />
			</IconButton>
			<Drawer
				anchor={phone ? "bottom" : "right"}
				open={open}
				onClose={close}
				// Pressed inside a link row: a click in the note must not reach the row either.
				onClick={(event) => event.stopPropagation()}
				slotProps={{
					paper: {
						id: noteId,
						role: "dialog",
						"aria-modal": true,
						"aria-labelledby": titleId,
						sx: phone
							? {
									borderRadius: `${radii.sheet}px ${radii.sheet}px 0 0`,
									maxHeight: "85dvh",
									display: "flex",
									flexDirection: "column",
								}
							: {
									width: DRAWER_WIDTH,
									maxWidth: "100vw",
									display: "flex",
									flexDirection: "column",
								},
					},
				}}
			>
				{phone && (
					<Box
						aria-hidden
						sx={(t) => ({
							width: 44,
							height: 5,
							borderRadius: 3,
							bgcolor: t.vars.palette.kosh.line2,
							mx: "auto",
							mt: 1.25,
							flex: "none",
						})}
					/>
				)}
				<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, px: 3, pt: phone ? 1.5 : 3, flex: "none" }}>
					<Typography id={titleId} variant="h2" sx={{ flex: 1, minWidth: 0, pt: 0.5 }}>
						{title}
					</Typography>
					<IconButton aria-label="Close" onClick={close} sx={{ mr: -1.5, mt: -0.5 }}>
						<IconClose />
					</IconButton>
				</Box>
				<Typography
					variant="body1"
					component="div"
					sx={{
						px: 3,
						pt: 1.5,
						pb: "calc(24px + env(safe-area-inset-bottom))",
						overflowY: "auto",
						flex: 1,
						minHeight: 0,
						display: "flex",
						flexDirection: "column",
						gap: 2,
						"& p": { m: 0 },
					}}
				>
					{children}
				</Typography>
			</Drawer>
		</>
	);
};

interface InfoPartProps {
	/** "For example", "How Kosh works it out", "For this account". */
	heading: string;
	/** An example sits on a tinted panel, so it reads apart from the explanation. */
	tone?: "plain" | "example";
	children: ReactNode;
}

/** One part of a note under its own small heading. Lines of an example are each a `<p>`. */
export const InfoPart = ({ heading, tone = "plain", children }: InfoPartProps) => (
	<Box
		component="section"
		sx={(t) => ({
			display: "flex",
			flexDirection: "column",
			gap: 0.75,
			...(tone === "example"
				? { bgcolor: t.vars.palette.kosh.surface2, borderRadius: `${radii.menuItem}px`, p: 2 }
				: {}),
		})}
	>
		<Typography variant="eyebrow" component="h3" sx={{ m: 0 }}>
			{heading}
		</Typography>
		<Box sx={{ color: "text.primary", display: "flex", flexDirection: "column", gap: 0.5 }}>{children}</Box>
	</Box>
);
