import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { MenuItem } from "@connected-repo/ui-mui/form/MenuItem";
import { IconCheck, IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Menu } from "@connected-repo/ui-mui/navigation/Menu";
import { CASH_FOR, type CashFor, type DirectoryAccount } from "@connected-repo/zod-schemas/kosh/people.zod";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { useRefreshPeople } from "@frontend/modules/access/people.queries";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

const W = ACCOUNT.cashFor;

/**
 * Whose the cash is in an account that trades shares and F&O from one cash
 * (ADR-040): the owner chooses, everyone else reads it. Shown only on an
 * account with F&O.
 */
export const CashForFact = ({ account }: { account: DirectoryAccount }) => {
	const snack = useSnack();
	const queryClient = useQueryClient();
	const refresh = useRefreshPeople();
	const setCashFor = useMutation(orpc.portfolio.setCashFor.mutationOptions());
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	const owner = account.myLevel === "owner";

	const choose = async (cashFor: CashFor) => {
		setAnchor(null);
		if (cashFor === account.cashFor) return;
		try {
			await setCashFor.mutateAsync({ accountId: account.id, cashFor });
			await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: orpc.money.key() })]);
			snack(W.done);
		} catch (error) {
			snack(errorWords(error, W.failed));
		}
	};

	return (
		<Box>
			<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2 }}>
				<Typography component="dt" variant="body2">
					{W.label}
				</Typography>
				<Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 700, color: "text.primary", textAlign: "right" }}>
					{owner ? (
						<Button
							size="small"
							variant="text"
							endIcon={<IconChevronDown />}
							aria-label={W.change}
							aria-haspopup="menu"
							disabled={setCashFor.isPending}
							onClick={(e) => setAnchor(e.currentTarget)}
							sx={{ fontWeight: 700, mr: -1 }}
						>
							{W.option[account.cashFor]}
						</Button>
					) : (
						W.option[account.cashFor]
					)}
				</Typography>
			</Box>
			<Typography variant="caption" component="p" sx={{ m: 0, mt: 0.25 }}>
				{W.hint[account.cashFor]}
			</Typography>
			<Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
				{CASH_FOR.map((c) => (
					<MenuItem key={c} selected={c === account.cashFor} onClick={() => void choose(c)} sx={{ alignItems: "flex-start", gap: 1, maxWidth: 340 }}>
						<IconCheck sx={{ visibility: c === account.cashFor ? "visible" : "hidden", mt: 0.25 }} fontSize="small" />
						<Box sx={{ minWidth: 0 }}>
							<Typography variant="body2" sx={{ fontWeight: 600 }}>
								{W.option[c]}
							</Typography>
							<Typography variant="caption" component="p" sx={{ m: 0, whiteSpace: "normal" }}>
								{W.hint[c]}
							</Typography>
						</Box>
					</MenuItem>
				))}
			</Menu>
		</Box>
	);
};
