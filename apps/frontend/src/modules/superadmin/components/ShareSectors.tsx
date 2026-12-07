import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SectorShare } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { SECTOR_DESK } from "@frontend/copy/sector_desk.copy";
import { useDebounced } from "@frontend/hooks/useDebounced";
import { errorWords } from "@frontend/modules/access/people.utils";
import { type FormEvent, useId, useState } from "react";
import { MIN_SEARCH, searchable } from "../review.utils";
import { useSectorShareSearch, useSetShareSector } from "../sectors.queries";

const WORDS = SECTOR_DESK;

/** Find a share, then put it in a sector by hand or give it back to the broker's. */
export const ShareSectors = ({ sectors }: { sectors: readonly string[] }) => {
	const [text, setText] = useState("");
	const settled = searchable(useDebounced(text, 400));
	const results = useSectorShareSearch(settled);
	const listId = useId();
	const typed = text.trim();

	return (
		<SectionCard title={WORDS.sharesTitle} subtitle={WORDS.sharesHint}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
				<TextField
					label={WORDS.shareSearch}
					type="search"
					value={text}
					onChange={(event) => setText(event.target.value)}
					helperText={typed !== "" && typed.length < MIN_SEARCH ? WORDS.index.searchShort : WORDS.shareSearchHelp}
					autoComplete="off"
					fullWidth
					slotProps={{ htmlInput: { maxLength: 60 } }}
				/>
				{/* The sectors in use, offered as the sector field is typed in. */}
				<datalist id={listId}>
					{sectors.map((s) => (
						<option key={s} value={s} />
					))}
				</datalist>
				<Box aria-live="polite" sx={{ display: "flex", flexDirection: "column", gap: 1, "&:empty": { display: "none" } }}>
					{settled === undefined ? null : results.isPending ? (
						<Typography variant="body2">{WORDS.index.searching}</Typography>
					) : results.isError ? (
						<Typography variant="body2" color="error">
							{errorWords(results.error, WORDS.index.failed)}
						</Typography>
					) : results.data.length === 0 ? (
						<Typography variant="body2">{WORDS.index.noMatch}</Typography>
					) : (
						<Box
							component="ul"
							sx={(theme) => ({
								m: 0,
								p: 0,
								listStyle: "none",
								"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
							})}
						>
							{results.data.map((share) => (
								<ShareRow key={share.instrumentId} share={share} listId={listId} />
							))}
						</Box>
					)}
				</Box>
			</Box>
		</SectionCard>
	);
};

const ShareRow = ({ share, listId }: { share: SectorShare; listId: string }) => {
	const [editing, setEditing] = useState(false);
	const [sector, setSector] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const save = useSetShareSector();
	const fieldId = useId();

	const send = async (next: string | null) => {
		setFailure(null);
		try {
			await save.mutateAsync({ instrumentId: share.instrumentId, sector: next });
			setEditing(false);
		} catch (error) {
			setFailure(errorWords(error, WORDS.index.saveFailed));
		}
	};
	const submit = (event: FormEvent) => {
		event.preventDefault();
		const typed = sector.trim();
		if (typed === "") {
			setProblem(WORDS.sectorMissing);
			document.getElementById(fieldId)?.focus();
			return;
		}
		void send(typed);
	};

	return (
		<Box component="li" sx={{ py: 1.25, display: "flex", flexDirection: "column", gap: 1 }}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
				<Box sx={{ flex: 1, minWidth: 200 }}>
					<Typography variant="subtitle2" component="div">
						{share.symbol} · {share.name}
					</Typography>
					<Typography variant="caption" component="div">
						{[share.isin, WORDS.brokerSector(share.brokerSector)].filter(Boolean).join(" · ")}
					</Typography>
				</Box>
				{share.chosenSector && <Tag tone="new">{WORDS.chosenSector(share.chosenSector)}</Tag>}
				{!editing && (
					<Button
						variant="outlined"
						onClick={() => {
							setSector(share.chosenSector ?? share.brokerSector ?? "");
							setProblem(null);
							setEditing(true);
						}}
					>
						{WORDS.edit}
					</Button>
				)}
				{share.chosenSector && !editing && (
					<Button variant="text" onClick={() => void send(null)} disabled={save.isPending}>
						{WORDS.useBroker}
					</Button>
				)}
			</Box>
			{editing && (
				<Box
					component="form"
					noValidate
					onSubmit={submit}
					sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 1 }}
				>
					<TextField
						id={fieldId}
						label={WORDS.sectorField}
						value={sector}
						onChange={(event) => {
							setSector(event.target.value);
							setProblem(null);
						}}
						error={problem !== null}
						helperText={problem ?? WORDS.sectorHelp}
						autoComplete="off"
						sx={{ flex: 1, minWidth: 200 }}
						slotProps={{ htmlInput: { maxLength: 120, list: listId } }}
					/>
					<Button type="submit" variant="contained" disabled={save.isPending}>
						{WORDS.save}
					</Button>
					<Button variant="text" onClick={() => setEditing(false)} disabled={save.isPending}>
						{WORDS.cancel}
					</Button>
				</Box>
			)}
			{failure && <Banner tone="bad">{failure}</Banner>}
		</Box>
	);
};
