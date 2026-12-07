import { formatDate } from "@connected-repo/ui-mui/format/date";
import type { PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { OVERVIEW } from "@frontend/copy/overview.copy";

const WORDS = OVERVIEW.recentMoves;

/** How many scripts show before "Show all". */
export const FIRST_ROWS = 6;

/** "This month, compared with the close on 30 Nov 2026"; the day names its own date. */
export const spanWords = (p: Pick<PeriodMoves, "period" | "from" | "to">): string =>
	WORDS.compared(p.period === "day" ? formatDate(p.to) : WORDS.span[p.period], formatDate(p.from));

/** The scripts to show: the weakest first (the server's order), all of them when asked. */
export const shownScripts = <S>(scripts: readonly S[], all: boolean): S[] =>
	all ? [...scripts] : scripts.slice(0, FIRST_ROWS);
