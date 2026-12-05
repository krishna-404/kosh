import { db } from "@backend/db/db";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it } from "vitest";
import { eventFor, stopRealtime, streamFor } from "./services/realtime.service";

// Who is told what over the live stream. Postgres only delivers a NOTIFY
// once its transaction commits, and tests run inside one, so the stream is
// read through `eventFor` (what each person is told of a change).

/** Someone with a confirmed login, so a share reaches them, not an invite. */
async function signUp() {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return session;
}

describe("live updates", () => {
	let anilId: string;
	let zerodha: string;
	let holderId: string;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		anilId = defaultContext.user.id;
		const portfolio = createRouterClient(portfolioRouter, {
			context: defaultContext,
		});
		holderId = (await portfolio.createPerson({ displayName: "Anil" })).id;
		zerodha = (
			await portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
	});

	it("tells a ledger change only to people who can see that account", async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		const priya = await signUp();
		const stranger = await signUp();
		const access = createRouterClient(accessRouter, {
			context: defaultContext,
		});
		await access.grant({
			target: { personId: holderId },
			email: priya.user.email ?? "",
			level: "view",
		});

		const change = { type: "ledger" as const, accountId: zerodha };
		expect(await eventFor(anilId, change)).toEqual({ type: "ledger" });
		expect(await eventFor(priya.user.id, change)).toEqual({ type: "ledger" });
		expect(await eventFor(stranger.user.id, change)).toBeNull();
	});

	it("stops telling someone whose access was removed", async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		const priya = await signUp();
		const access = createRouterClient(accessRouter, {
			context: defaultContext,
		});
		const { grantId } = await access.grant({
			target: { accountId: zerodha },
			email: priya.user.email ?? "",
			level: "view",
		});
		expect(
			await eventFor(priya.user.id, { type: "ledger", accountId: zerodha }),
		).toEqual({ type: "ledger" });
		await access.revoke({ grantId });
		expect(
			await eventFor(priya.user.id, { type: "ledger", accountId: zerodha }),
		).toBeNull();
	});

	it("tells access changes only to the people named, and prices to everyone", async () => {
		expect(
			await eventFor(anilId, { type: "access", userIds: [anilId] }),
		).toEqual({ type: "access" });
		expect(
			await eventFor(anilId, { type: "access", userIds: ["someone-else"] }),
		).toBeNull();
		expect(await eventFor(anilId, { type: "prices" })).toEqual({
			type: "prices",
		});
		expect(
			await eventFor(anilId, { type: "ledger", accountId: "no-such-account" }),
		).toBeNull();
	});

	it("ends a stream when its request goes away", async () => {
		const controller = new AbortController();
		const stream = streamFor(anilId, controller.signal);
		const next = stream.next();
		controller.abort();
		expect(await next).toEqual({ done: true, value: undefined });
		await stopRealtime();
	});
});
