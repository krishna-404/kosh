import { formatDate } from "@connected-repo/ui-mui/format/date";
import type { PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { OVERVIEW } from "@frontend/copy/overview.copy";

const WORDS = OVERVIEW.lately;

/** How many scripts show before "Show all". */
export const FIRST_ROWS = 6;

/** "This month, since the close on 30 Nov 2024"; the day says which day it was. */
export const spanWords = (p: Pick<PeriodMoves, "period" | "from" | "to">): string =>
	p.period === "day"
		? `${WORDS.span.day(formatDate(p.to))}, ${WORDS.since(formatDate(p.from))}`
		: `${WORDS.span[p.period]}, ${WORDS.since(formatDate(p.from))}`;

/** The scripts to show: the weakest first (the server's order), all of them when asked. */
export const shownScripts = <S>(scripts: readonly S[], all: boolean): S[] =>
	all ? [...scripts] : scripts.slice(0, FIRST_ROWS);
