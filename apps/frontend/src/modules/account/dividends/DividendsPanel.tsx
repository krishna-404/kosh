import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState, SpotIcon } from "@connected-repo/ui-mui/kosh/EmptyState";
import {
	IconAlert,
	IconBank,
	IconCheck,
	IconEdit,
	IconUndo,
} from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { ActionMenu, type MenuAction } from "@frontend/modules/access/components/ActionMenu";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import type { RowHandlers } from "./components/DividendRow";
import { DividendsSummary } from "./components/DividendsSummary";
import { DividendYears } from "./components/DividendYears";
import { ReceiptDialog } from "./components/ReceiptDialog";
import {
	dividendFacts,
	groupByFinancialYear,
	type RowChoice,
	rowChoices,
	rupees,
	scriptName,
} from "./dividends.utils";
import { useDividendActions } from "./useDividendActions";

interface DividendsPanelProps {
	accountId: string;
}

/**
 * What this is, before any figure: why Kosh works dividends out, and the
 * rule — returns count the announcement on the ex-date; what reached the
 * bank is a record, kept to follow up a difference. Said once, here.
 */
const Lead = ({ canAnswer }: { canAnswer: boolean }) => (
	<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.75, maxWidth: 820 }}>
		<SpotIcon size="sm" sx={{ display: { xs: "none", sm: "grid" } }}>
			<IconBank />
		</SpotIcon>
		<Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 0.75 }}>
			<Typography color="text.secondary">{D.lead.why}</Typography>
			<Typography color="text.primary">{D.lead.rule(canAnswer)}</Typography>
		</Box>
	</Box>
);

const Column = ({ children, busy }: { children: ReactNode; busy?: boolean }) => (
	<Box
		component="section"
		aria-label={D.label}
		aria-busy={busy || undefined}
		sx={{ display: "flex", flexDirection: "column", gap: { xs: 2, md: 2.25 }, minWidth: 0 }}
	>
		{children}
	</Box>
);

/**
 * One account's dividends. A dividend is paid to the holder's bank, so no
 * statement shows it: Kosh works out what was due from the announcement and
 * counts it on the ex-date — final. Here a person records what reached the
 * bank (amount, day, the bank's reference), marks one that hasn't come, or
 * clears what they recorded; none of it changes returns. Someone who can
 * only view sees everything and no buttons.
 */
export const DividendsPanel = ({ accountId }: DividendsPanelProps) => (
	// One instance per account, so an open menu or dialog never outlives the account it was about.
	<AccountDividends key={accountId} accountId={accountId} />
);

const AccountDividends = ({ accountId }: DividendsPanelProps) => {
	const list = useQuery(orpc.dividends.list.queryOptions({ input: { accountId } }));
	const actions = useDividendActions(accountId);
	const theme = useTheme();
	// Read straight away (there is no server render), so a phone never draws the desktop row first.
	const compact = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true });

	const years = useMemo(() => groupByFinancialYear(list.data?.dividends ?? []), [list.data]);
	// Years opened or closed by hand; until then only the latest is open.
	const [toggled, setToggled] = useState<Record<number, boolean>>({});
	const isOpen = (startYear: number): boolean =>
		toggled[startYear] ?? startYear === years[0]?.startYear;

	// What each overlay is about stays while it closes; `turn` gives a reopened dialog a clean form.
	const [menu, setMenu] = useState<{ anchor: HTMLElement; dividend: Dividend } | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);
	const [recording, setRecording] = useState<{ dividend: Dividend; turn: number } | null>(null);
	const [receiptOpen, setReceiptOpen] = useState(false);

	if (list.data === undefined) {
		if (list.isError)
			return (
				<Banner
					tone="bad"
					action={
						<Button variant="outlined" onClick={() => void list.refetch()}>
							{D.retry}
						</Button>
					}
				>
					{errorWords(list.error, D.loadFailed)}
				</Banner>
			);
		return (
			<Column busy>
				<Box sx={{ maxWidth: 820 }}>
					<Skeleton variant="text" />
					<Skeleton variant="text" />
					<Skeleton variant="text" width="60%" />
				</Box>
				<Skeleton variant="rounded" height={132} sx={{ borderRadius: 2.5 }} />
				<Skeleton variant="rounded" height={420} sx={{ borderRadius: 2.5 }} />
			</Column>
		);
	}

	const { canAnswer, dividends } = list.data;
	const openReceipt = (dividend: Dividend) => {
		setRecording((was) => ({ dividend, turn: (was?.turn ?? 0) + 1 }));
		setReceiptOpen(true);
	};

	const handlers: RowHandlers | undefined = canAnswer
		? {
				onRecord: openReceipt,
				onMenu: (anchor, dividend) => {
					setMenu({ anchor, dividend });
					setMenuOpen(true);
				},
			}
		: undefined;

	/** Everything a row's menu offers; on desktop recording what reached the bank is a button in the row instead. */
	const menuActions = (dividend: Dividend): MenuAction[] => {
		const record: MenuAction = {
			key: "record",
			label: dividend.state === "received" ? D.act.changeFull : D.act.recordFull,
			hint: D.act.recordHint,
			icon: <IconEdit />,
			// Once the menu has handed focus back to its button — so the dialog can take it,
			// and return it there when it closes.
			onSelect: () => window.setTimeout(() => openReceipt(dividend), 0),
		};
		const choices: Record<RowChoice, MenuAction> = {
			arrived: {
				key: "arrived",
				label: D.act.asAnnounced(rupees(dividend.amount)),
				hint: D.act.asAnnouncedHint,
				icon: <IconCheck />,
				onSelect: () => void actions.arrived(dividend),
			},
			missing: {
				key: "missing",
				label: D.act.missing,
				hint: D.act.missingHint,
				icon: <IconAlert />,
				onSelect: () => void actions.missing(dividend),
			},
			clear: {
				key: "clear",
				label: D.act.clear,
				hint: D.act.clearHint,
				icon: <IconUndo />,
				onSelect: () => void actions.clear(dividend),
			},
		};
		const more = rowChoices(dividend).map((choice) => choices[choice]);
		return compact ? [record, ...more] : more;
	};

	return (
		<Column>
			<Lead canAnswer={canAnswer} />

			{dividends.length === 0 ? (
				<SectionCard>
					<EmptyState icon={<IconBank />} title={D.none.title}>
						{D.none.body}
					</EmptyState>
				</SectionCard>
			) : (
				<>
					<DividendsSummary
						data={list.data}
						busy={actions.busy}
						onMarkAll={
							canAnswer
								? () =>
										void actions.markAllArrived(
											dividends.filter((d) => d.counted && d.state === "open"),
										)
								: undefined
						}
					/>
					<DividendYears
						years={years}
						isOpen={isOpen}
						onToggle={(startYear) =>
							setToggled((was) => ({ ...was, [startYear]: !isOpen(startYear) }))
						}
						handlers={handlers}
						compact={compact}
						busy={actions.busy}
					/>
				</>
			)}

			{canAnswer && menu && (
				<ActionMenu
					anchorEl={menuOpen ? menu.anchor : null}
					onClose={() => setMenuOpen(false)}
					title={D.act.menu(scriptName(menu.dividend), formatDate(menu.dividend.exDate))}
					sheetTitle={`${scriptName(menu.dividend)} · ${rupees(menu.dividend.amount)}`}
					sheetSubtitle={[...dividendFacts(menu.dividend), D.state[menu.dividend.state]].join(
						" · ",
					)}
					doneLabel={D.act.done}
					actions={menuActions(menu.dividend)}
				/>
			)}
			{canAnswer && recording && (
				<ReceiptDialog
					key={`${recording.dividend.id}:${recording.turn}`}
					open={receiptOpen}
					dividend={recording.dividend}
					onClose={() => setReceiptOpen(false)}
					onSave={actions.receipt}
				/>
			)}
		</Column>
	);
};
