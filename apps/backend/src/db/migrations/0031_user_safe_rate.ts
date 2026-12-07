import { change } from "../db_script";

// The yearly rate a person could have had with no risk (a fixed deposit's,
// a T-bill's), which Sharpe and Sortino measure against, as a fraction:
// 0.0650 is 6.5%. Null is the default, 6.5%.

change(async (db) => {
	await db.changeTable("users", (t) => ({
		safeRate: t.add(t.decimal(6, 4).nullable()),
	}));
});
