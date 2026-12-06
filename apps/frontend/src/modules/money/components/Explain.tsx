import { InfoButton } from "@connected-repo/ui-mui/kosh/InfoButton";
import { whatIs } from "@frontend/copy/info.copy";

/**
 * The ⓘ beside a figure or word, with its note from `copy/info.copy.ts`:
 * `<Explain {...INFO.xirr} />`, or `body` filled in where the note takes a
 * figure. Its name is the note's `ask`, else "What is <title>?".
 */
export const Explain = ({ title, body, ask }: { title: string; body: string; ask?: string }) => (
	<InfoButton label={ask ?? whatIs(title)} title={title}>
		{body}
	</InfoButton>
);
