import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconSectors } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { Page } from "@frontend/components/layout/Page";
import { MONEY } from "@frontend/copy/money.copy";
import { NAV, ROUTES } from "@frontend/copy/nav.copy";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { ScopePicker } from "@frontend/modules/money/components/ScopePicker";
import { isNotFound } from "@frontend/modules/money/holdings/holdings.utils";
import { useSectors } from "@frontend/modules/money/money.queries";
import { staleSx } from "@frontend/modules/money/overview/overview.utils";
import { EVERYTHING, scopeSearch, useScope } from "@frontend/modules/money/scope";
import { SectorsCard } from "@frontend/modules/money/sectors/SectorsCard";
import { useSpan } from "@frontend/modules/money/view.queries";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useBaseline } from "../baseline.queries";

/**
 * Sectors: what is held now, by the sector a broker's holdings statement
 * files each share under, each sector against the main baseline over the
 * header's period — weakest first, each opening to its own scripts.
 */
export default function SectorsPage() {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const { scope, setScope } = useScope();
	const span = useSpan();
	const baseline = useBaseline();
	const sectors = useSectors(scope, span);
	const [scopeGone, setScopeGone] = useState(false);

	// A group or account that is not there any more: say so once and show everything.
	const gone = scope.kind !== "everything" && isNotFound(sectors.error);
	useEffect(() => {
		if (!gone) return;
		setScopeGone(true);
		setScope(EVERYTHING);
	}, [gone, setScope]);
	const pickScope = (next: Scope) => {
		setScopeGone(false);
		setScope(next);
	};

	const data = sectors.data;
	return (
		<Page
			title={NAV.sectors}
			subtitle={SECTORS.subtitle(baseline.name)}
			actions={<ScopePicker value={scope} onChange={pickScope} />}
		>
			{scopeGone && <Banner>{MONEY.scopeGone}</Banner>}
			{sectors.isPending || gone ? (
				<Skeleton variant="rounded" height={420} sx={{ borderRadius: 2.5 }} />
			) : sectors.isError || !data ? (
				<Banner
					tone="bad"
					action={
						<Button variant="outlined" onClick={() => void sectors.refetch()}>
							{MONEY.retry}
						</Button>
					}
				>
					{errorWords(sectors.error, SECTORS.loadFailed)}
				</Banner>
			) : data.empty ? (
				<SectionCard>
					<EmptyState
						icon={<IconSectors />}
						title={SECTORS.empty.title}
						actions={
							<Button component={Link} to={ROUTES.accounts} variant="contained">
								{SECTORS.empty.action}
							</Button>
						}
					>
						{SECTORS.empty.body}
					</EmptyState>
				</SectionCard>
			) : (
				<Box aria-busy={sectors.isPlaceholderData} sx={staleSx(sectors.isPlaceholderData)}>
					<SectorsCard sectors={data} search={scopeSearch(scope)} phone={phone} />
				</Box>
			)}
		</Page>
	);
}
