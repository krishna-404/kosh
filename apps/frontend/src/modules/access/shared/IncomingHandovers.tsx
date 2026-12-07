import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDay } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { HolderAvatar } from "@connected-repo/ui-mui/kosh/HolderAvatar";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Handover } from "@connected-repo/zod-schemas/kosh/handover.zod";
import { HANDOVER, handoverWhat } from "@frontend/copy/handover.copy";
import { useRefreshPeople } from "@frontend/modules/access/people.queries";
import { errorWords, firstNameOf } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

/** An offer to make the signed-in person an owner, with Accept and Decline. */
const Offer = ({ offer }: { offer: Handover }) => {
	const snack = useSnack();
	const refresh = useRefreshPeople();
	const accept = useMutation(orpc.handovers.accept.mutationOptions());
	const decline = useMutation(orpc.handovers.decline.mutationOptions());
	const [failure, setFailure] = useState<string | null>(null);
	const busy = accept.isPending || decline.isPending;
	const from = firstNameOf(offer.from.name);
	const what = handoverWhat(offer.target);

	const answer = async (yes: boolean) => {
		setFailure(null);
		try {
			await (yes ? accept : decline).mutateAsync({ handoverId: offer.id });
			await refresh();
			snack(yes ? HANDOVER.accepted(what) : HANDOVER.declined);
		} catch (error) {
			setFailure(errorWords(error, HANDOVER.answerFailed));
		}
	};

	return (
		<SectionCard>
			<Box sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
				<HolderAvatar name={offer.from.name} colorKey={offer.from.userId} size="sm" />
				<Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.5 }}>
					<Typography variant="h5" component="h2">
						{HANDOVER.incomingTitle(offer.from.name, what)}
					</Typography>
					<Typography variant="body2">
						{offer.keepView ? HANDOVER.incomingKeepView(from) : HANDOVER.incomingStepOff(from)}{" "}
						{HANDOVER.expires(formatDay(offer.expiresAt))}
					</Typography>
					<Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap" }}>
						<Button variant="contained" onClick={() => void answer(true)} disabled={busy}>
							{HANDOVER.accept}
						</Button>
						<Button variant="outlined" onClick={() => void answer(false)} disabled={busy}>
							{HANDOVER.decline}
						</Button>
					</Box>
					{failure && (
						<Banner tone="bad" sx={{ mt: 1 }}>
							{failure}
						</Banner>
					)}
				</Box>
			</Box>
		</SectionCard>
	);
};

/** Every hand-over waiting on the signed-in person's answer. */
export const IncomingHandovers = ({ offers }: { offers: readonly Handover[] }) => (
	<>
		{offers.map((offer) => (
			<Offer key={offer.id} offer={offer} />
		))}
	</>
);
