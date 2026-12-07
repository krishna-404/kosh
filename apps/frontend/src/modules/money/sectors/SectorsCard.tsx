import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sector, SectorScript, Sectors } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { INFO } from "@frontend/copy/info.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { type ReactNode, useId, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useBaseline } from "../baseline.queries";
import { Explain } from "../components/Explain";
import { Gap } from "../components/Gap";
import { spanWords } from "../overview/moves.utils";
import { largest } from "../overview/overview.utils";
import { Against, SectorAgainst } from "./Against";

/** Name, bar, price change, the gap in words, rupees — the header and every row share it. */
const columns = (phone: boolean): string =>
	phone ? "minmax(0, 1fr) 64px 108px" : "minmax(0, 1fr) 110px 92px 124px 104px";

const rowSx = (phone: boolean, indent = false) => ({
	display: "grid",
	gridTemplateColumns: columns(phone),
	alignItems: "center",
	gap: phone ? 1.25 : 1.5,
	width: "100%",
	minHeight: phone ? 56 : 48,
	pl: indent ? (phone ? 3.5 : 5) : 2.5,
	pr: 2.5,
	py: 0.75,
	textAlign: "left",
});

interface SectorsCardProps {
	sectors: Sectors;
	/** The scope, as a query string, carried to a script. */
	search: string;
	phone: boolean;
}

/**
 * Every sector held, weakest against the baseline first, then the scripts no
 * statement has named a sector for. Each opens to its own scripts, weakest
 * first. Words follow docs/kosh/07-voice.md.
 */
export const SectorsCard = ({ sectors, search, phone }: SectorsCardProps) => {
	const baseline = useBaseline();
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
	const toggle = (key: string) =>
		setOpen((now) => {
			const next = new Set(now);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});

	const listed = [...sectors.sectors, ...(sectors.unknown ? [sectors.unknown] : [])];
	const max = largest(listed.map((s) => s.versus));
	const compared = sectors.sectors.filter((s) => s.versus !== null);
	const behind = compared.filter((s) => (s.versus ?? 0) < 0).length;
	const span =
		sectors.from && sectors.to ? spanWords({ period: sectors.period, from: sectors.from, to: sectors.to }) : undefined;

	return (
		<SectionCard padding="none" title={SECTORS.title} subtitle={span}>
			{!span && (
				<Typography variant="body2" sx={{ px: 2.5, pb: 1.5 }}>
					{SECTORS.noMarket(baseline.name)}
				</Typography>
			)}
			{listed.length === 0 ? (
				<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
					{SECTORS.noScripts}
				</Typography>
			) : (
				<Box sx={(theme) => ({ borderTop: `1px solid ${theme.vars.palette.kosh.line}` })}>
					{compared.length > 0 && (
						<Typography variant="caption" component="p" sx={{ px: 2.5, pt: 1.5, m: 0 }}>
							{SECTORS.worse(behind, compared.length, baseline.name)}
						</Typography>
					)}
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: columns(phone),
							gap: phone ? 1.25 : 1.5,
							px: 2.5,
							pt: 1,
							pb: 0.5,
							"& > *:not(:first-of-type)": { textAlign: "right" },
						}}
					>
						<Typography variant="caption" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
							{SECTORS.colSector}
							<Explain {...INFO.sector} />
						</Typography>
						{!phone && <span />}
						<Typography variant="caption" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, justifyContent: "flex-end" }}>
							{SECTORS.colMove}
							<Explain {...INFO.sectorMove(baseline.words)} />
						</Typography>
						<Typography variant="caption">{SECTORS.colAgainst(baseline.name)}</Typography>
						{!phone && <Typography variant="caption">{SECTORS.colChange}</Typography>}
					</Box>
					<Box
						component="ul"
						sx={(theme) => ({
							listStyle: "none",
							m: 0,
							p: 0,
							"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
						})}
					>
						{listed.map((sector) => {
							const key = sector.sector ?? "";
							return (
								<SectorRow
									key={key}
									sector={sector}
									max={max}
									open={open.has(key)}
									onToggle={() => toggle(key)}
									search={search}
									phone={phone}
								/>
							);
						})}
					</Box>
					<Typography variant="caption" component="p" sx={{ px: 2.5, py: 1.5, m: 0 }}>
						{SECTORS.notCounted} {SECTORS.fromStatements}
						<Explain {...INFO.sectorIndex} />
					</Typography>
				</Box>
			)}
		</SectionCard>
	);
};

interface SectorRowProps {
	sector: Sector;
	max: number;
	open: boolean;
	onToggle: () => void;
	search: string;
	phone: boolean;
}

const SectorRow = ({ sector, max, open, onToggle, search, phone }: SectorRowProps) => {
	const listId = useId();
	const name = sector.sector ?? SECTORS.unknown;
	return (
		<li>
			<ButtonBase
				onClick={onToggle}
				aria-expanded={open}
				aria-controls={listId}
				sx={(theme) => ({
					...rowSx(phone),
					transition: theme.transitions.create("background-color", { duration: 200 }),
					"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
					"&.Mui-focusVisible": { outlineOffset: -2 },
				})}
			>
				<Box sx={{ minWidth: 0, display: "flex", alignItems: "center", gap: 1 }}>
					<Box
						component="span"
						sx={(theme) => ({
							display: "inline-flex",
							flex: "none",
							color: theme.vars.palette.kosh.ink2,
							transform: open ? "rotate(180deg)" : "none",
							transition: theme.transitions.create("transform", { duration: 200 }),
						})}
					>
						<IconChevronDown fontSize="small" />
					</Box>
					<Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
						<Typography variant="subtitle2" component="div">
							{name}
						</Typography>
						<Typography variant="caption" component="div">
							<Money value={sector.value} sx={{ fontSize: "inherit", color: "inherit" }} /> ·{" "}
							<Percent value={sector.share} sx={{ fontSize: "inherit", color: "inherit" }} /> {SECTORS.shareOf} ·{" "}
							{SECTORS.scripts(sector.scripts.length)}
						</Typography>
						{sector.index && (
							<Typography variant="caption" component="div">
								<SectorAgainst figures={sector} through />
							</Typography>
						)}
					</Box>
				</Box>
				<Figures move={sector.move} versus={sector.versus} change={sector.change} max={max} phone={phone} />
			</ButtonBase>
			{open && (
				<Box
					component="ul"
					id={listId}
					sx={(theme) => ({
						listStyle: "none",
						m: 0,
						p: 0,
						bgcolor: theme.vars.palette.kosh.surface2,
						"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
					})}
				>
					{sector.scripts.map((script) => (
						<ScriptRow
							key={script.instrumentId}
							script={script}
							indexName={sector.index?.name ?? null}
							max={max}
							search={search}
							phone={phone}
						/>
					))}
				</Box>
			)}
		</li>
	);
};

interface ScriptRowProps {
	script: SectorScript;
	/** Its sector's index, when it has one. */
	indexName: string | null;
	max: number;
	search: string;
	phone: boolean;
}

const ScriptRow = ({ script, indexName, max, search, phone }: ScriptRowProps) => (
	<li>
		<ButtonBase
			component={RouterLink}
			to={`${scriptPath(script.instrumentId)}${search}`}
			sx={(theme) => ({
				...rowSx(phone, true),
				transition: theme.transitions.create("background-color", { duration: 200 }),
				"&:hover": { bgcolor: theme.vars.palette.kosh.surface },
				"&.Mui-focusVisible": { outlineOffset: -2 },
			})}
		>
			<Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
				<Typography variant="body2" component="div" sx={{ fontWeight: 600 }}>
					{script.name}
				</Typography>
				<Typography variant="caption" component="div">
					<Money value={script.value} sx={{ fontSize: "inherit", color: "inherit" }} />
				</Typography>
				{indexName && (
					<Typography variant="caption" component="div">
						<Against name={indexName} value={script.versusIndex} />
					</Typography>
				)}
				{script.since && (
					<Typography variant="caption" component="div">
						{SECTORS.since(formatDate(script.since))}
					</Typography>
				)}
			</Box>
			<Figures move={script.move} versus={script.versus} change={script.change} max={max} phone={phone} />
		</ButtonBase>
	</li>
);

interface FiguresProps {
	move: number | null;
	versus: number | null;
	change: string | null;
	max: number;
	phone: boolean;
}

/** The bar, the price change, the gap in words and the rupees, as the columns say. */
const Figures = ({ move, versus, change, max, phone }: FiguresProps): ReactNode => (
	<>
		{!phone && <DivergingBar value={versus ?? 0} max={max} width={110} />}
		<Percent value={move} sign="always" sx={{ textAlign: "right", fontSize: "0.8125rem" }} />
		<Gap value={versus} sx={{ justifyContent: "flex-end", fontWeight: 700, fontSize: "0.8125rem" }} />
		{!phone && (
			<Money
				value={change}
				sign="always"
				sx={(theme) => ({ textAlign: "right", fontSize: "0.8125rem", color: theme.vars.palette.kosh.ink2 })}
			/>
		)}
	</>
);
