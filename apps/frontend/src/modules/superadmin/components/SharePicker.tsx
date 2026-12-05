import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { IconSearch } from "@connected-repo/ui-mui/kosh/icons";
import { RowItem } from "@connected-repo/ui-mui/kosh/RowItem";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { KoshTheme } from "@connected-repo/ui-mui/theme/ThemeProvider";
import type { ShareChoice, ShareRef } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { useDebounced } from "@frontend/hooks/useDebounced";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useShareSearch } from "../review.queries";
import { MIN_SEARCH, searchable } from "../review.utils";

/** How long the typing must pause before a search goes: each one counts against the desk's limit. */
const SEARCH_PAUSE_MS = 400;
/** Enough to choose from; a longer list means the search needs another letter. */
const SHOWN = 8;

interface SharePickerProps {
	/** What is being chosen: "Share", "The company it becomes". */
	label: string;
	value: ShareRef | null;
	onChange: (share: ShareRef | null) => void;
	/** Why the choice cannot be sent, under the field. */
	error?: string;
	/** For the form to move the focus here when something is missing. */
	id?: string;
}

const frame = (theme: KoshTheme) =>
	({
		border: `1px solid ${theme.vars.palette.kosh.line}`,
		borderRadius: "12px",
		overflow: "hidden",
	}) as const;

/**
 * Choose a listed share by symbol, name or ISIN. One Kosh does not know yet
 * (no one has held it) is made known first, so an action can lead to it.
 */
export const SharePicker = ({ label, value, onChange, error, id }: SharePickerProps) => {
	const [text, setText] = useState("");
	const settled = searchable(useDebounced(text, SEARCH_PAUSE_MS));
	const results = useShareSearch(value ? undefined : settled);
	const addShare = useMutation(orpc.corporateActions.review.addShare.mutationOptions());
	const [addFailed, setAddFailed] = useState<string | null>(null);

	const pick = async (choice: ShareChoice) => {
		setAddFailed(null);
		if (choice.id !== null) {
			setText("");
			return onChange({
				id: choice.id,
				symbol: choice.symbol,
				name: choice.name,
				isin: choice.isin || null,
			});
		}
		try {
			const share = await addShare.mutateAsync({ isin: choice.isin });
			setText("");
			onChange(share);
		} catch (failure) {
			setAddFailed(errorWords(failure, REVIEW.picker.addFailed));
		}
	};

	if (value)
		return (
			<Box
				role="group"
				aria-label={label}
				sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}
			>
				<Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
					{label}
				</Typography>
				<Box sx={frame}>
					<RowItem
						primary={`${value.symbol} · ${value.name}`}
						secondary={value.isin ?? undefined}
						trailing={
							<Button
								variant="text"
								aria-label={REVIEW.picker.changeLabel(label)}
								onClick={() => onChange(null)}
							>
								{REVIEW.picker.change}
							</Button>
						}
					/>
				</Box>
				{error && (
					<Typography variant="caption" component="p" color="error" sx={{ m: 0 }}>
						{error}
					</Typography>
				)}
			</Box>
		);

	const typed = text.trim();
	let found: ReactNode = null;
	if (settled !== undefined)
		found = results.isPending ? (
			<Typography variant="body2">{REVIEW.picker.searching}</Typography>
		) : results.isError ? (
			<Typography variant="body2" color="error">
				{errorWords(results.error, REVIEW.picker.failed)}
			</Typography>
		) : results.data.length === 0 ? (
			<Typography variant="body2">{REVIEW.picker.noMatch}</Typography>
		) : (
			<Box
				component="ul"
				aria-label={REVIEW.picker.results(label)}
				sx={(theme) => ({ ...frame(theme), m: 0, p: 0, listStyle: "none" })}
			>
				{results.data.slice(0, SHOWN).map((choice) => (
					<Box
						component="li"
						key={choice.id ?? choice.isin}
						sx={(theme) => ({
							"& + &": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
						})}
					>
						<RowItem
							onClick={addShare.isPending ? undefined : () => void pick(choice)}
							primary={`${choice.symbol} · ${choice.name}`}
							secondary={[choice.isin, choice.exchanges.join(", ")].filter(Boolean).join(" · ")}
							trailing={choice.id === null ? <Tag>{REVIEW.picker.notKnown}</Tag> : undefined}
						/>
					</Box>
				))}
			</Box>
		);

	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
			<TextField
				id={id}
				label={label}
				type="search"
				value={text}
				onChange={(event) => {
					setText(event.target.value);
					setAddFailed(null);
				}}
				error={Boolean(error)}
				helperText={
					error ?? (typed !== "" && typed.length < MIN_SEARCH ? REVIEW.searchShort : REVIEW.search)
				}
				autoComplete="off"
				fullWidth
				slotProps={{
					htmlInput: { maxLength: 60 },
					input: {
						startAdornment: (
							<Box
								aria-hidden
								sx={(theme) => ({
									display: "flex",
									mr: 1,
									color: theme.vars.palette.kosh.ink3,
									"& svg": { fontSize: 20 },
								})}
							>
								<IconSearch />
							</Box>
						),
					},
				}}
			/>
			<Box
				aria-live="polite"
				sx={{ display: "flex", flexDirection: "column", gap: 1, "&:empty": { display: "none" } }}
			>
				{found}
				{addShare.isPending && <Typography variant="body2">{REVIEW.picker.adding}</Typography>}
				{addFailed && (
					<Typography variant="body2" color="error">
						{addFailed}
					</Typography>
				)}
			</Box>
		</Box>
	);
};
