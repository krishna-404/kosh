/** What one market-data sync did, and why it stopped early if it did. */
export interface SyncReport {
	daysFetched: number;
	/** Exchange days (NSE's and BSE's files) still to fetch. */
	daysRemaining: number;
	barsWritten: number;
	/** New corporate-action announcements stored. */
	actionsFound: number;
	/** Months of NSE's corporate-actions feed still to fetch. */
	monthsRemaining: number;
	/** Corporate actions that began to apply in this run (two sources agreed). */
	actionsApplied: number;
	/** Dividends newly worked out (or corrected) from announcements × holdings. */
	dividendsFound: number;
	/** Why the run stopped early, in words fit for a status line. */
	problems: string[];
}

export const emptyReport = (): SyncReport => ({
	daysFetched: 0,
	daysRemaining: 0,
	barsWritten: 0,
	actionsFound: 0,
	monthsRemaining: 0,
	actionsApplied: 0,
	dividendsFound: 0,
	problems: [],
});
