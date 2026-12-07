import { formatDate } from "@connected-repo/ui-mui/format/date";
import type { PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { OVERVIEW } from "@frontend/copy/overview.copy";

const WORDS = OVERVIEW.recentMoves;

/** "The last month, compared with the close on 6 Nov 2026"; the latest day names its own date. */
export const spanWords = (p: Pick<PeriodMoves, "period" | "from" | "to">): string =>
	WORDS.compared(p.period === "1d" ? formatDate(p.to) : WORDS.span[p.period], formatDate(p.from));
