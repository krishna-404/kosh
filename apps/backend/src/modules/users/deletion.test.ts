import { db } from "@backend/db/db";
import { tbus } from "@backend/events/tbus";
import { auth } from "@backend/modules/auth/auth.config";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { DELETION_GRACE_MS } from "@connected-repo/zod-schemas/users/deletion.zod";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { meRouter } from "./me.user_app.router";
import {
	cancelDeletionOnSignIn,
	purgeDueDeletions,
	purgeUser,
} from "./services/deletion.users.service";

// Deleting a login: a grace period, then the login and the accounts only it
// owned go; accounts someone else also owns stay.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	id: context.user.id,
	email: context.user.email ?? "",
	me: createRouterClient(meRouter, { context }),
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
});

async function signUp() {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	"ALPHAX,INE001A01011,2025-09-04,NSE,EQ,EQ,buy,false,10.000000,100.000000,TB1,OB1,2025-09-04T10:00:00",
	"ALPHAX,INE001A01011,2025-09-05,NSE,EQ,EQ,sell,false,4.000000,110.000000,TB2,OB2,2025-09-05T10:00:00",
].join("\n");

const sentTo = (userId: string, kind: string) =>
	vi
		.mocked(tbus.publish)
		.mock.calls.map(([event]) =>
			typeof event === "object" && event !== null && "data" in event
				? event.data
				: null,
		)
		.filter(
			(data): data is { userId: string; kind: string; title: string } =>
				typeof data === "object" &&
				data !== null &&
				"userId" in data &&
				"kind" in data &&
				data.userId === userId &&
				data.kind === kind,
		);

describe("deleting a login", () => {
	let anil: ReturnType<typeof as>;
	let holderId: string;
	let mine: string;
	let shared: string;
	let priya: ReturnType<typeof as>;
	let ravi: ReturnType<typeof as>;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		holderId = (await anil.portfolio.createPerson({ displayName: "Anil" })).id;
		mine = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
		shared = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Family",
			})
		).id;
		await anil.imports.apply({
			accountId: mine,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		priya = await signUp();
		ravi = await signUp();
		await anil.access.grant({
			target: { accountId: mine },
			email: priya.email,
			level: "view",
		});
		await anil.access.grant({
			target: { accountId: shared },
			email: ravi.email,
			level: "owner",
		});
	});

	it("lists only the accounts nobody else owns, and who would lose them", async () => {
		const state = await anil.me.deletion();
		expect(state.requestedAt).toBeNull();
		expect(state.soleAccounts).toEqual([
			{ id: mine, label: "Anil Zerodha", holderName: "Anil", others: 1 },
		]);
	});

	it("asks for the address typed out, then ends every session and waits", async () => {
		await expect(
			anil.me.deleteAccount({ confirmEmail: "someone@else.com" }),
		).rejects.toThrow(/Type your email address/);
		await anil.me.deleteAccount({ confirmEmail: anil.email.toUpperCase() });
		expect(await db.sessions.where({ userId: anil.id }).count()).toBe(0);
		// Even a session the cookie cache still vouches for is refused.
		await expect(anil.me.deletion()).rejects.toThrow(/not authenticated/);
		const row = await db.users
			.find(anil.id)
			.select("deletionRequestedAt", "deletedAt");
		expect(row.deletionRequestedAt).not.toBeNull();
		expect(row.deletedAt).toBeNull();

		// Nothing goes before the grace runs out.
		expect((await purgeDueDeletions()).users).toBe(0);
		expect(
			await db.brokerAccounts.unscope("default").where({ id: mine }).count(),
		).toBe(1);
	});

	it("is called off by signing in again", async () => {
		// A real sign-in: better-auth's new session clears the request.
		const ravisRow = await db.users.find(ravi.id).select("email");
		await db.users.find(ravi.id).update({ deletionRequestedAt: Date.now() });
		await auth.api.signInEmail({
			body: { email: ravisRow.email ?? "", password: "password123" },
		});
		expect(
			(await db.users.find(ravi.id).select("deletionRequestedAt"))
				.deletionRequestedAt,
		).toBeNull();

		await db.users.find(anil.id).update({ deletionRequestedAt: Date.now() });
		await cancelDeletionOnSignIn(anil.id);
		expect(
			(await db.users.find(anil.id).select("deletionRequestedAt"))
				.deletionRequestedAt,
		).toBeNull();
	});

	it("erases the login and its own accounts once the grace is over, and keeps shared ones", async () => {
		const trades = await db.$query<{
			n: string;
		}>`SELECT count(*) AS n FROM trades WHERE account_id = ${mine}`;
		expect(Number(trades.rows[0]?.n)).toBeGreaterThan(0);
		await db.users
			.find(anil.id)
			.update({ deletionRequestedAt: Date.now() - DELETION_GRACE_MS - 1 });
		vi.mocked(tbus.publish).mockClear();

		expect(await purgeDueDeletions()).toEqual({ users: 1, failures: 0 });

		// The account only Anil owned is gone, ledger and all.
		expect(
			await db.brokerAccounts.unscope("default").where({ id: mine }).count(),
		).toBe(0);
		const ledger = await db.$query<{ n: string }>`
			SELECT (SELECT count(*) FROM trades WHERE account_id = ${mine})
				+ (SELECT count(*) FROM raw_trades WHERE account_id = ${mine})
				+ (SELECT count(*) FROM import_batches WHERE account_id = ${mine})
				+ (SELECT count(*) FROM events WHERE account_id = ${mine})
				+ (SELECT count(*) FROM import_files WHERE account_id = ${mine}) AS n`;
		expect(Number(ledger.rows[0]?.n)).toBe(0);

		// The one Ravi also owns stays, with its holder; Ravi still owns it.
		expect(
			await db.brokerAccounts.unscope("default").where({ id: shared }).count(),
		).toBe(1);
		expect(
			await db.persons.unscope("default").where({ id: holderId }).count(),
		).toBe(1);
		expect(
			await db.accessGrants
				.where({ accountId: shared, userId: ravi.id, revokedAt: null })
				.count(),
		).toBe(1);

		// The login is anonymous, signed out everywhere, and holds nothing.
		const user = await db.users.find(anil.id);
		expect(user).toMatchObject({
			name: "Deleted user",
			email: null,
			image: null,
		});
		expect(user.deletedAt).not.toBeNull();
		expect(await db.sessions.where({ userId: anil.id }).count()).toBe(0);
		expect(await db.accounts.where({ userId: anil.id }).count()).toBe(0);
		expect(
			await db.accessGrants.where({ userId: anil.id, revokedAt: null }).count(),
		).toBe(0);
		expect(
			await db.accessGrants
				.where({ userId: anil.id, endReason: "account_deleted" })
				.count(),
		).toBeGreaterThan(0);

		// Priya could see the account that went, and is told.
		await vi.waitFor(() =>
			expect(sentTo(priya.id, "access_changed")).toHaveLength(1),
		);
		expect(sentTo(priya.id, "access_changed")[0]?.title).toBe(
			"Anil Zerodha is no longer in Kosh",
		);
		expect(sentTo(ravi.id, "access_changed")).toHaveLength(0);

		// Done once: a second run finds nothing.
		expect(await purgeUser(anil.id)).toEqual({ accounts: 0 });
	});
});
