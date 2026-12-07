import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { toNumber } from "@connected-repo/ui-mui/format/money";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconAlert, IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { PnlScript } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { accountPath, scriptPath } from "@frontend/copy/nav.copy";
import { PNL } from "@frontend/copy/pnl.copy";
import { type ReactNode, useState } from "react";
import { Link as RouterLink } from "react-router";
import { largest } from "../overview/overview.utils";
import { sidesOf, splitWords } from "./pnl.utils";

interface ScriptsMadeLostProps {
	scripts: PnlScript[];
	/** "since 31 Dec 2024", or that it is the whole history. */
	when: string;
	/** The scope, as a query string, carried to a script's page. */
	search: string;
	phone: boolean;
	/** Room for the two cards side by side. */
	wide: boolean;
}

/** Rows shown before "Show all". */
const FIRST = 8;

const pathOf = (s: PnlScript, search: string): string =>
	s.assetAccountId ? accountPath(s.assetAccountId) : `${scriptPath(s.instrumentId)}${search}`;

/** One script: what it made or lost in all, and from what. */
const Row = ({ s, max, search, phone }: { s: PnlScript; max: number; search: string; phone: boolean }) => (
	<li>
		<ButtonBase
			component={RouterLink}
			to={pathOf(s, search)}
			sx={(theme) => ({
				display: "grid",
				gridTemplateColumns: phone ? "minmax(0, 1fr) 56px 88px" : "minmax(0, 1fr) 96px 104px",
				alignItems: "center",
				columnGap: 1.5,
				width: "100%",
				minHeight: 56,
				px: 2.5,
				py: 1,
				textAlign: "left",
				transition: theme.transitions.create("background-color", { duration: 200 }),
				"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
				"&.Mui-focusVisible": { outlineOffset: -2 },
			})}
		>
			<Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
				<Typography variant="subtitle2" component="div">
					{s.name}
				</Typography>
				<Typography variant="caption" component="div">
					{splitWords(s)}
				</Typography>
				{!s.costKnown && (
					<Typography variant="caption" component="div">
						{PNL.costUnknown}
					</Typography>
				)}
			</Box>
			<DivergingBar value={toNumber(s.made)} max={max} width={phone ? 56 : 96} />
			<Money
				value={s.made}
				sign="always"
				tone="auto"
				notation={phone ? "compact" : "full"}
				sx={{ textAlign: "right", fontWeight: 700 }}
			/>
		</ButtonBase>
	</li>
);

const Title = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
	<Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
		{icon}
		{children}
	</Box>
);

interface SideProps {
	title: ReactNode;
	list: PnlScript[];
	nothing: string;
	max: number;
	when: string;
	search: string;
	phone: boolean;
}

const Side = ({ title, list, nothing, max, when, search, phone }: SideProps) => {
	const [all, setAll] = useState(false);
	const shown = all ? list : list.slice(0, FIRST);
	return (
		<SectionCard
			padding="none"
			title={title}
			action={<Typography variant="caption">{PNL.listsCaption(when)}</Typography>}
		>
			{list.length === 0 ? (
				<Typography variant="body2" sx={{ px: 2.5, pt: 0.5, pb: 2.5 }}>
					{nothing}
				</Typography>
			) : (
				<Box
					component="ul"
					sx={(theme) => ({
						listStyle: "none",
						m: 0,
						p: 0,
						"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
					})}
				>
					{shown.map((s) => (
						<Row key={s.instrumentId} s={s} max={max} search={search} phone={phone} />
					))}
				</Box>
			)}
			{list.length > FIRST && (
				<Box sx={{ px: 1.5, py: 1 }}>
					<Button variant="text" onClick={() => setAll((v) => !v)}>
						{all ? PNL.showFewer : PNL.showAll(list.length)}
					</Button>
				</Box>
			)}
		</SectionCard>
	);
};

/**
 * Every script that made or lost money over the header's days, sold ones
 * too: where money was lost (the biggest loss first) apart from where it was
 * made (the biggest first), on one scale. Each row opens the script's page.
 */
export const ScriptsMadeLost = ({ scripts, when, search, phone, wide }: ScriptsMadeLostProps) => {
	const sides = sidesOf(scripts);
	const max = largest(scripts.map((s) => toNumber(s.made)));
	const common = { max, when, search, phone };
	return (
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: wide ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
				gap: 2.25,
				alignItems: "start",
			}}
		>
			<Side
				{...common}
				list={sides.lost}
				nothing={PNL.nothingLost}
				title={
					<Title
						icon={
							<IconAlert
								aria-hidden
								fontSize="small"
								sx={(theme) => ({ color: theme.vars.palette.kosh.dangerText })}
							/>
						}
					>
						{PNL.lostTitle}
					</Title>
				}
			/>
			<Side
				{...common}
				list={sides.made}
				nothing={PNL.nothingMade}
				title={
					<Title
						icon={<IconTrend aria-hidden fontSize="small" sx={(theme) => ({ color: theme.vars.palette.kosh.pos })} />}
					>
						{PNL.madeTitle}
					</Title>
				}
			/>
		</Box>
	);
};
