import Box from "@mui/material/Box";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Popover from "@mui/material/Popover";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { type ReactNode, useId, useRef, useState } from "react";
import { radii } from "../theme/tokens";
import { IconInfo } from "./icons";
import { useBackCloses } from "./use-back-closes";

interface InfoButtonProps {
	/** What the button says to a screen reader: "What is Price gains?". */
	label: string;
	/** The thing being explained, as the heading of the note ("Price gains"). */
	title: ReactNode;
	/** One to three plain sentences; a tiny example only where it really helps. */
	children: ReactNode;
	sx?: SxProps<Theme>;
}

const NOTE_WIDTH = 300;

/**
 * The ⓘ beside a figure or a word that needs explaining. Pressing it opens a
 * short note about that one thing: a popover beside it on a wide screen, a
 * sheet from the bottom on a phone. Escape, Back or a tap outside closes it,
 * and focus goes back to the button.
 *
 * Use it only where a person would ask "what is this?" — never on every label.
 */
export const InfoButton = ({ label, title, children, sx }: InfoButtonProps) => {
	const [open, setOpen] = useState(false);
	const anchor = useRef<HTMLButtonElement>(null);
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("sm"));
	const titleId = useId();
	const noteId = useId();
	const close = () => setOpen(false);
	// Back (the phone's, the browser's) closes the note instead of leaving the page.
	useBackCloses(open, close);

	const note = (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
			<Typography id={titleId} variant="subtitle2" component="h2" sx={{ m: 0 }}>
				{title}
			</Typography>
			<Typography variant="body2" component="div" sx={{ color: "text.secondary", "& p": { m: 0 }, "& p + p": { mt: 0.75 } }}>
				{children}
			</Typography>
		</Box>
	);

	return (
		<>
			<IconButton
				ref={anchor}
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
			{phone ? (
				<Drawer
					anchor="bottom"
					open={open}
					onClose={close}
					slotProps={{
						paper: {
							id: noteId,
							role: "dialog",
							"aria-labelledby": titleId,
							sx: {
								borderTopLeftRadius: `${radii.sheet}px`,
								borderTopRightRadius: `${radii.sheet}px`,
								px: 2.5,
								pt: 2.5,
								pb: "calc(24px + env(safe-area-inset-bottom))",
							},
						},
					}}
				>
					{note}
				</Drawer>
			) : (
				<Popover
					open={open}
					anchorEl={anchor.current}
					onClose={close}
					anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
					transformOrigin={{ vertical: "top", horizontal: "center" }}
					slotProps={{
						paper: {
							id: noteId,
							role: "dialog",
							"aria-labelledby": titleId,
							sx: { maxWidth: NOTE_WIDTH, p: 2, mt: 0.5, borderRadius: `${radii.menu}px` },
						},
					}}
				>
					{note}
				</Popover>
			)}
		</>
	);
};
