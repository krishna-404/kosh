import type { StatementPreview } from "@connected-repo/zod-schemas/kosh/statements.zod";

// What every analyser (one per statement kind) hands the pipeline: what the
// statement would do, shown before anything changes, and how to do it.

export type Problem = NonNullable<StatementPreview["problem"]>;
export type PreviewRow = StatementPreview["rows"][number];

/** What a statement would do, and how to do it. */
export interface Analysis {
	summary: StatementPreview["summary"];
	span: { from: string; to: string } | null;
	errors: { row: number; message: string }[];
	rows: PreviewRow[];
	problem: Problem | null;
	meta: Record<string, unknown>;
	/** New rows kept only as evidence (a broker's share credits): worth a batch even with nothing else new. */
	evidence?: number;
	/** Write the raw rows and their interpretation. Runs inside the apply transaction. */
	write: (batchId: string) => Promise<void>;
}

/** Rows go to the database in groups this big. */
const CHUNK = 400;

export const chunks = <T>(items: T[], size = CHUNK): T[][] => {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size)
		out.push(items.slice(i, i + size));
	return out;
};

export const toEpoch = (date: string): number =>
	Date.parse(`${date}T00:00:00Z`);
