import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { useSearchParams } from "react-router";
import type { AccountInfo } from "../account.types";
import { DividendsPanel } from "../dividends/DividendsPanel";
import { LedgerView } from "./cash/LedgerView";
import { TradesView } from "./cash/TradesView";

type View = "money" | "trades" | "dividends";
const VIEW_PARAM = "view";

/**
 * Cash flows: the ledger as Kosh understood it — every line with what it
 * said and what Kosh took it to be — then the trades, then the dividends
 * (which never reach the ledger). Which view is open lives in the address
 * (`?tab=cash&view=trades`).
 */
export const CashFlowsTab = ({ info }: { info: AccountInfo }) => {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const [params, setParams] = useSearchParams();
	const asked = params.get(VIEW_PARAM);
	const view: View = asked === "trades" || asked === "dividends" ? asked : "money";
	const setView = (next: View) =>
		setParams(
			(current) => {
				const updated = new URLSearchParams(current);
				if (next === "money") updated.delete(VIEW_PARAM);
				else updated.set(VIEW_PARAM, next);
				return updated;
			},
			{ replace: true },
		);

	return (
		<>
			<Box sx={{ display: "flex" }}>
				<Segmented<View>
					ariaLabel={ACCOUNT.cash.viewLabel}
					value={view}
					onChange={setView}
					fullWidth={phone}
					options={[
						{ value: "money", label: ACCOUNT.cash.viewMoney },
						{ value: "trades", label: ACCOUNT.cash.viewTrades },
						// Dividends never reach the broker's ledger: worked out here from the
						// announcements, with what reached the bank beside them.
						{ value: "dividends", label: ACCOUNT.cash.viewDividends },
					]}
				/>
			</Box>
			{view === "money" && <LedgerView info={info} phone={phone} />}
			{view === "trades" && <TradesView info={info} phone={phone} />}
			{view === "dividends" && <DividendsPanel accountId={info.account.id} />}
		</>
	);
};
