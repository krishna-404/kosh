import { change } from "../db_script";

// A sale whose money went straight to the holder's bank, never through the
// account: shares accepted in a buyback, or tendered in an open offer or a
// delisting offer. The person records it; Kosh counts it as a sale and the
// money as taken out that day.

change(async (db) => {
	await db.changeTable("trades", (t) => ({
		paidToBank: t.add(t.boolean().default(false)),
	}));
});
