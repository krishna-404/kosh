import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { toNumber } from "@connected-repo/ui-mui/format/money";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconProfitLoss } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { Page } from "@frontend/components/layout/Page";
import { FNO } from "@frontend/copy/fno.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { NAV, ROUTES } from "@frontend/copy/nav.copy";
import { PNL } from "@frontend/copy/pnl.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { ScopePicker } from "@frontend/modules/money/components/ScopePicker";
import { isNotFound, windowWords } from "@frontend/modules/money/holdings/holdings.utils";
import { useFno, usePnl } from "@frontend/modules/money/money.queries";
import { FnoCard } from "@frontend/modules/money/overview/FnoCard";
import { staleSx } from "@frontend/modules/money/overview/overview.utils";
import { MadeCard } from "@frontend/modules/money/pnl/MadeCard";
import { PnlSectorsCard } from "@frontend/modules/money/pnl/PnlSectorsCard";
import { ScriptsMadeLost } from "@frontend/modules/money/pnl/ScriptsMadeLost";
import { EVERYTHING, scopeSearch, useScope } from "@frontend/modules/money/scope";
import { useSpan, useView } from "@frontend/modules/money/view.queries";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";

const stack = { display: "flex", flexDirection: "column", gap: { xs: 2, md: 2.75 } } as const;

/**
 * Profit and loss: what the money made or lost over the header's period and
 * where — sales, what is still held, dividends and charges; then by sector and
 * by script, losses apart from gains. F&O's own card only when the header
 * counts F&O; with F&O off, nothing here mentions it.
 */
export default function ProfitLossPage() {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const wide = useMediaQuery(theme.breakpoints.up("lg"));
	const { scope, setScope } = useScope();
	const span = useSpan();
	const { kinds } = useView().view;
	const withFno = kinds.includes("fno");
	const fnoOnly = withFno && kinds.length === 1;
	const pnl = usePnl(scope, span);
	const fno = useFno(scope, span);
	const [scopeGone, setScopeGone] = useState(false);

	// A group or account that is not there any more: say so once and show everything.
	const gone = scope.kind !== "everything" && isNotFound(pnl.error);
	useEffect(() => {
		if (!gone) return;
		setScopeGone(true);
		setScope(EVERYTHING);
	}, [gone, setScope]);
	const pickScope = (next: Scope) => {
		setScopeGone(false);
		setScope(next);
	};

	const data = pnl.data;
	const fnoCard = (sharesMade: number | null, stale: boolean) => (
		<FnoCard
			fno={fno.data}
			isPending={fno.isPending}
			failed={fno.isError ? errorWords(fno.error, FNO.loadFailed) : null}
			onRetry={() => void fno.refetch()}
			stale={fno.isPlaceholderData && !stale}
			sharesMade={sharesMade}
		/>
	);

	let body: ReactNode;
	if (pnl.isPending || gone) body = <Skeleton variant="rounded" height={420} sx={{ borderRadius: 2.5 }} />;
	else if (pnl.isError || !data)
		body = (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void pnl.refetch()}>
						{MONEY.retry}
					</Button>
				}
			>
				{errorWords(pnl.error, PNL.loadFailed)}
			</Banner>
		);
	// Only F&O counts: it has no shares to split, so its own card is the page.
	else if (fnoOnly) body = fnoCard(null, false);
	else if (data.flags.empty)
		body = (
			<SectionCard>
				<EmptyState
					icon={<IconProfitLoss />}
					title={PNL.empty.title}
					actions={
						<Button component={Link} to={ROUTES.accounts} variant="contained">
							{PNL.empty.action}
						</Button>
					}
				>
					{PNL.empty.body}
				</EmptyState>
			</SectionCard>
		);
	else {
		const stale = pnl.isPlaceholderData;
		const when = windowWords(data.window, span.range) ?? PNL.allHistory;
		body = (
			<Box aria-busy={stale} sx={[stack, staleSx(stale)]}>
				<MadeCard pnl={data} when={when} phone={phone} />
				<PnlSectorsCard sectors={data.sectors} phone={phone} />
				<ScriptsMadeLost
					scripts={data.scripts}
					when={when}
					search={scopeSearch(scope)}
					phone={phone}
					wide={wide}
				/>
				{withFno && fnoCard(toNumber(data.made), stale)}
			</Box>
		);
	}

	return (
		<Page title={NAV.pnl} subtitle={PNL.subtitle} actions={<ScopePicker value={scope} onChange={pickScope} />}>
			{scopeGone && <Banner>{MONEY.scopeGone}</Banner>}
			{body}
		</Page>
	);
}
