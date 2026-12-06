import { InfoButton, InfoPart } from "@connected-repo/ui-mui/kosh/InfoButton";
import { NOTE_PARTS, type Note, whatIs } from "@frontend/copy/info.copy";
import type { ReactNode } from "react";

interface ExplainProps extends Omit<Note, "here"> {
	/** This page's own figures: a sentence, or sentences and a drawing. */
	here?: ReactNode;
	/** More parts (`InfoPart`s) after `here`: the same figure for the benchmarks, say. */
	parts?: ReactNode;
}

/**
 * The ⓘ beside a figure or word, with its note from `copy/info.copy.ts`:
 * `<Explain {...INFO.xirr} here={…} />`. The note reads: what it is, an
 * example, this page's own figures, then how Kosh works it out. Its name is
 * the note's `ask`, else "What is <title>?".
 */
export const Explain = ({ title, ask, body, example, here, parts, how }: ExplainProps) => (
	<InfoButton label={ask ?? whatIs(title)} title={title}>
		<p>{body}</p>
		{example && example.length > 0 && (
			<InfoPart heading={NOTE_PARTS.example} tone="example">
				{example.map((line) => (
					<p key={line}>{line}</p>
				))}
			</InfoPart>
		)}
		{here && <InfoPart heading={NOTE_PARTS.here}>{typeof here === "string" ? <p>{here}</p> : here}</InfoPart>}
		{parts}
		{how && (
			<InfoPart heading={NOTE_PARTS.how}>
				<p>{how}</p>
			</InfoPart>
		)}
	</InfoButton>
);
