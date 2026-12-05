import { db } from "@backend/db/db";
import {
	type AskKind,
	type AskOutcome,
	type Asks,
	nextAskState,
} from "@connected-repo/zod-schemas/device/asks";

/** What the person has answered to each device ask (push, install): the same on every device. */
export const asksOf = async (userId: string): Promise<Asks> =>
	(await db.users.find(userId).get("asks")) ?? {};

/** One more answer, on the snooze ladder (`nextAskState`). Returns every ask the account knows. */
export const recordAsk = async (params: {
	userId: string;
	kind: AskKind;
	outcome: AskOutcome;
	now?: number;
}): Promise<Asks> => {
	const { userId, kind, outcome, now = Date.now() } = params;
	return db.$transaction(async () => {
		const current = (await db.users.find(userId).forUpdate().get("asks")) ?? {};
		const next: Asks = {
			...current,
			[kind]: nextAskState(current[kind], outcome, now),
		};
		await db.users.find(userId).update({ asks: next });
		return next;
	});
};
