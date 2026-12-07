import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { RowItem } from "@connected-repo/ui-mui/kosh/RowItem";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { IndexChoice } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { SECTOR_DESK } from "@frontend/copy/sector_desk.copy";
import { useDebounced } from "@frontend/hooks/useDebounced";
import { errorWords } from "@frontend/modules/access/people.utils";
import { type ReactNode, useEffect, useState } from "react";
import { MIN_SEARCH, searchable } from "../review.utils";
import { useIndexSearch, useSetSectorIndex } from "../sectors.queries";

const WORDS = SECTOR_DESK.index;

interface IndexDialogProps {
	/** The sector being changed; null while closed. */
	sector: string | null;
	onClose: () => void;
}

/** "Change index": search funds and shares, pick one, or compare the sector with nothing. */
export const IndexDialog = ({ sector, onClose }: IndexDialogProps) => {
	const [text, setText] = useState("");
	const settled = searchable(useDebounced(text, 400));
	const results = useIndexSearch(sector ? settled : undefined);
	const save = useSetSectorIndex();
	const [failure, setFailure] = useState<string | null>(null);

	useEffect(() => {
		if (sector === null) return;
		setText("");
		setFailure(null);
	}, [sector]);

	const choose = async (pick: IndexChoice["pick"] | null) => {
		if (!sector) return;
		setFailure(null);
		try {
			await save.mutateAsync({ sector, pick });
			onClose();
		} catch (error) {
			setFailure(errorWords(error, WORDS.saveFailed));
		}
	};

	const typed = text.trim();
	let found: ReactNode = null;
	if (settled !== undefined)
		found = results.isPending ? (
			<Typography variant="body2">{WORDS.searching}</Typography>
		) : results.isError ? (
			<Typography variant="body2" color="error">
				{errorWords(results.error, WORDS.failed)}
			</Typography>
		) : results.data.length === 0 ? (
			<Typography variant="body2">{WORDS.noMatch}</Typography>
		) : (
			<Box
				component="ul"
				aria-label={WORDS.results}
				sx={(theme) => ({
					m: 0,
					p: 0,
					listStyle: "none",
					border: `1px solid ${theme.vars.palette.kosh.line}`,
					borderRadius: "12px",
					overflow: "hidden",
					"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
				})}
			>
				{results.data.map((choice) => (
					<li key={choice.pick.kind === "fund" ? `fund:${choice.pick.code}` : choice.pick.id}>
						<RowItem
							onClick={save.isPending ? undefined : () => void choose(choice.pick)}
							primary={choice.name}
							trailing={choice.pick.kind === "fund" ? <Tag>{WORDS.fromAmfi}</Tag> : undefined}
						/>
					</li>
				))}
			</Box>
		);

	return (
		<ResponsiveDialog
			open={sector !== null}
			onClose={onClose}
			maxWidth="sm"
			title={WORDS.title(sector ?? "")}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={save.isPending}>
						{WORDS.cancel}
					</Button>
					<Button variant="outlined" onClick={() => void choose(null)} disabled={save.isPending}>
						{WORDS.clear}
					</Button>
				</>
			}
		>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
				<Typography color="text.secondary">{WORDS.body}</Typography>
				<TextField
					label={WORDS.search}
					type="search"
					value={text}
					onChange={(event) => setText(event.target.value)}
					helperText={typed !== "" && typed.length < MIN_SEARCH ? WORDS.searchShort : WORDS.searchHelp}
					autoComplete="off"
					fullWidth
					slotProps={{ htmlInput: { maxLength: 60 } }}
				/>
				<Box aria-live="polite" sx={{ display: "flex", flexDirection: "column", gap: 1, "&:empty": { display: "none" } }}>
					{found}
				</Box>
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
