import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconSwap } from "@connected-repo/ui-mui/kosh/icons";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import type { Handover } from "@connected-repo/zod-schemas/kosh/handover.zod";
import { HANDOVER, handoverWhat } from "@frontend/copy/handover.copy";
import { useRefreshPeople } from "@frontend/modules/access/people.queries";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";

/** Hand-overs the signed-in person offered that nobody has answered yet. */
export const OutgoingHandovers = ({ offers }: { offers: readonly Handover[] }) => {
	const snack = useSnack();
	const refresh = useRefreshPeople();
	const cancel = useMutation(orpc.handovers.cancel.mutationOptions());

	const takeBack = async (id: string) => {
		try {
			await cancel.mutateAsync({ handoverId: id });
			await refresh();
			snack(HANDOVER.takenBack);
		} catch (error) {
			snack(errorWords(error, HANDOVER.takeBackFailed));
		}
	};

	return (
		<>
			{offers.map((offer) => (
				<Banner
					key={offer.id}
					icon={<IconSwap fontSize="inherit" />}
					action={
						<Button
							variant="outlined"
							onClick={() => void takeBack(offer.id)}
							disabled={cancel.isPending}
						>
							{HANDOVER.takeBack}
						</Button>
					}
				>
					{HANDOVER.waiting(handoverWhat(offer.target), offer.to.name)}
				</Banner>
			))}
		</>
	);
};
