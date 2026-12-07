import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { InputAdornment } from "@connected-repo/ui-mui/form/InputAdornment";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { IconAdd, IconClose, IconSearch } from "@connected-repo/ui-mui/kosh/icons";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Stack } from "@connected-repo/ui-mui/layout/Stack";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import {
	type BaselineChoice,
	type BaselinePick,
	MAX_BASELINES,
} from "@connected-repo/zod-schemas/users/view.zod";
import { VIEW } from "@frontend/copy/view.copy";
import { useState } from "react";
import { useBaselineSearch, useSetView, useView } from "../view.queries";

const WORDS = VIEW.baselines;

/** One line: its name, what it is, and what can be done with it. */
const ChoiceRow = ({ choice, children }: { choice: BaselineChoice; children: React.ReactNode }) => (
	<Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 1, minHeight: 44 }}>
		<Box sx={{ flex: 1, minWidth: 0 }}>
			<Typography variant="body2" noWrap>
				{choice.name}
			</Typography>
			<Typography variant="caption" sx={{ color: "text.secondary" }}>
				{WORDS.kind[choice.kind]}
				{choice.waiting ? ` · ${WORDS.waiting}` : ""}
			</Typography>
		</Box>
		{children}
	</Box>
);

/**
 * What the money is compared with: the first one is what every "ahead of"
 * and "behind" is against, the others are shown beside it. Any index Kosh
 * tracks or AMFI lists, any share or fund, or the person's own accounts,
 * people and groups.
 */
export const BaselineDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
	const { baselines } = useView();
	const { set, isSaving } = useSetView();
	const [text, setText] = useState("");
	const found = useBaselineSearch(text, open);
	const chosen = new Set(baselines.map((b) => b.key));
	const refs = baselines.map((b) => b.ref);
	const full = baselines.length >= MAX_BASELINES;

	const save = (next: BaselinePick[]) => set({ baselines: next });
	const results = (found.data ?? []).filter((c) => !chosen.has(c.key));

	return (
		<ResponsiveDialog open={open} onClose={onClose} title={WORDS.title} subtitle={WORDS.body} maxWidth="sm">
			<Stack divider={<Box sx={{ borderTop: 1, borderColor: "divider" }} />}>
				{baselines.map((b, i) => (
					<ChoiceRow key={b.key} choice={b}>
						{i === 0 ? (
							<Tag>{WORDS.main}</Tag>
						) : (
							<Button size="small" disabled={isSaving} onClick={() => save([b.ref, ...refs.filter((_, j) => j !== i)])}>
								{WORDS.makeMain}
							</Button>
						)}
						<IconButton
							aria-label={`${WORDS.remove}: ${b.name}`}
							disabled={baselines.length === 1 || isSaving}
							onClick={() => save(refs.filter((_, j) => j !== i))}
						>
							<IconClose />
						</IconButton>
					</ChoiceRow>
				))}
			</Stack>

			<TextField
				fullWidth
				size="small"
				value={text}
				onChange={(e) => setText(e.target.value)}
				placeholder={WORDS.search}
				slotProps={{
					htmlInput: { "aria-label": WORDS.searchLabel, maxLength: 60 },
					input: {
						startAdornment: (
							<InputAdornment position="start">
								<IconSearch />
							</InputAdornment>
						),
					},
				}}
				sx={{ mt: 3, mb: 1 }}
			/>
			{full && (
				<Typography variant="caption" sx={{ color: "text.secondary" }}>
					{WORDS.full}
				</Typography>
			)}
			{text.trim().length > 1 && !found.isFetching && results.length === 0 && (
				<Typography variant="body2" sx={{ color: "text.secondary", py: 1 }}>
					{WORDS.nothing}
				</Typography>
			)}
			<Stack>
				{results.map((c) => (
					<ChoiceRow key={c.key} choice={c}>
						<Button
							size="small"
							startIcon={<IconAdd />}
							disabled={full || isSaving}
							onClick={() => save([...refs, c.ref])}
							aria-label={`${WORDS.add}: ${c.name}`}
						>
							{WORDS.add}
						</Button>
					</ChoiceRow>
				))}
			</Stack>
		</ResponsiveDialog>
	);
};
