import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { DEFAULT_SAFE_RATE } from "@connected-repo/zod-schemas/users/safe_rate.zod";
import { percentOf, SAFE_RATE } from "@frontend/copy/safe_rate.copy";
import { notify } from "@frontend/utils/notify";
import { useState } from "react";
import { useSafeRate, useSetSafeRate } from "../safe_rate.queries";

/** "7.25" → 0.0725; null when it is not a rate Kosh takes (0–20%, two decimals). */
const rateFrom = (typed: string): number | null => {
	if (!/^\d{1,2}(\.\d{1,2})?$/.test(typed.trim())) return null;
	const percent = Number(typed);
	return percent <= 20 ? Number((percent / 100).toFixed(4)) : null;
};

/** The rate Sharpe and Sortino measure against — 6.5% until the person sets their own. */
export const SafeRateCard = () => {
	const current = useSafeRate();
	const { set, isSaving } = useSetSafeRate();
	const [typed, setTyped] = useState<string | null>(null);
	const shown = typed ?? String(Number((current.rate * 100).toFixed(2)));
	const next = rateFrom(shown);
	const changed = typed !== null && next !== null && next !== current.rate;

	const save = (rate: number | null) =>
		set(rate, () => {
			setTyped(null);
			notify(SAFE_RATE.saved(percentOf(rate ?? DEFAULT_SAFE_RATE)));
		});

	return (
		<SectionCard title={SAFE_RATE.title}>
			<Typography variant="body2" sx={{ mb: 1.5 }}>
				{SAFE_RATE.body}
			</Typography>
			<Box
				component="form"
				onSubmit={(event) => {
					event.preventDefault();
					if (changed) save(next);
				}}
				sx={{ display: "flex", gap: 1, alignItems: "flex-start", flexWrap: "wrap" }}
			>
				<TextField
					label={SAFE_RATE.label}
					value={shown}
					onChange={(event) => setTyped(event.target.value)}
					inputMode="decimal"
					error={next === null}
					helperText={next === null ? SAFE_RATE.invalid : SAFE_RATE.help}
					sx={{ width: 200 }}
				/>
				<Button type="submit" variant="contained" disabled={!changed || isSaving} sx={{ mt: 1 }}>
					{SAFE_RATE.save}
				</Button>
				{current.chosen && (
					<Button variant="text" disabled={isSaving} onClick={() => save(null)} sx={{ mt: 1 }}>
						{SAFE_RATE.reset(percentOf(DEFAULT_SAFE_RATE))}
					</Button>
				)}
			</Box>
		</SectionCard>
	);
};
