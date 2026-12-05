import { db } from "@backend/db/db";
import { tbus } from "@backend/events/tbus";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { notificationsRouter } from "@backend/modules/notifications/notifications.router";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Who is told what, and on which channels. The bus is mocked in tests
// (test/setup.ts), so each message is read off what was published to it.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	id: context.user.id,
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	notifications: createRouterClient(notificationsRouter, { context }),
});
type Person = ReturnType<typeof as>;

async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

type Sent = {
	userId: string;
	kind: string;
	title: string;
	body: string;
	path: string;
	inApp: boolean;
	push: boolean;
	email: boolean;
};

const isSent = (value: unknown): value is Sent =>
	typeof value === "object" &&
	value !== null &&
	"userId" in value &&
	"kind" in value;

/** What the bus was given, read as messages. */
const sent = (): Sent[] =>
	vi
		.mocked(tbus.publish)
		.mock.calls.map(([event]) =>
			typeof event === "object" && event !== null && "data" in event
				? event.data
				: null,
		)
		.filter(isSent);

const sentTo = (userId: string, kind: string) =>
	sent().filter((m) => m.userId === userId && m.kind === kind);

const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	"ALPHAX,INE001A01011,2025-09-04,NSE,EQ,EQ,buy,false,10.000000,100.000000,TB1,OB1,2025-09-04T10:00:00",
	"NEWLIST,,2025-09-08,BSE,EQ,B,buy,false,50.000000,10.000000,TB3,OB3,2025-09-08T12:00:00",
].join("\n");

describe("notifications", () => {
	let anil: Person;
	let zerodha: string;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		const holderId = (
			await anil.portfolio.createPerson({ displayName: "Anil" })
		).id;
		zerodha = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
		vi.mocked(tbus.publish).mockClear();
	});

	it("tells someone who uses Kosh about a share, by email while they have no device to push to", async () => {
		const priya = await signUp();
		await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "view",
		});
		await vi.waitFor(() =>
			expect(sentTo(priya.id, "access_shared")).toHaveLength(1),
		);
		expect(sentTo(priya.id, "access_shared")[0]).toMatchObject({
			title: expect.stringContaining("shared Anil Zerodha with you"),
			path: "/shared",
			inApp: true,
			push: false,
			email: true,
		});
	});

	it("tells a change of level and a removal as access changes, never a second share", async () => {
		const priya = await signUp();
		const first = await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "view",
		});
		await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "edit",
		});
		await vi.waitFor(() =>
			expect(sentTo(priya.id, "access_changed")).toHaveLength(1),
		);
		expect(sentTo(priya.id, "access_changed")[0]?.title).toContain(
			"changed your access",
		);
		expect(sentTo(priya.id, "access_shared")).toHaveLength(1);

		const live = await db.accessGrants
			.where({ userId: priya.id, revokedAt: null })
			.select("id")
			.take();
		expect(live.id).not.toBe(first.grantId);
		await anil.access.revoke({ grantId: live.id });
		await vi.waitFor(() =>
			expect(sentTo(priya.id, "access_changed")).toHaveLength(2),
		);
		expect(sentTo(priya.id, "access_changed")[1]?.title).toContain(
			"removed your access",
		);
	});

	it("does not tell someone who leaves", async () => {
		const priya = await signUp();
		await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "view",
		});
		const grant = await db.accessGrants
			.where({ userId: priya.id, revokedAt: null })
			.select("id")
			.take();
		await priya.access.revoke({ grantId: grant.id });
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(sentTo(priya.id, "access_changed")).toHaveLength(0);
	});

	it("tells editors about questions and viewers about the statement, never the uploader", async () => {
		const ramesh = await signUp();
		const priya = await signUp();
		await anil.access.grant({
			target: { accountId: zerodha },
			email: ramesh.email,
			level: "edit",
		});
		await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "view",
		});
		vi.mocked(tbus.publish).mockClear();

		await anil.imports.apply({
			accountId: zerodha,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		await vi.waitFor(() => {
			expect(sentTo(ramesh.id, "questions_waiting")).toHaveLength(1);
			expect(sentTo(priya.id, "statement_added")).toHaveLength(1);
		});
		// One message each: the editor hears about the questions, not also the statement.
		expect(sentTo(ramesh.id, "statement_added")).toHaveLength(0);
		expect(sent().filter((m) => m.userId === anil.id)).toHaveLength(0);
		// Quiet by default: a statement is in the app only.
		expect(sentTo(priya.id, "statement_added")[0]).toMatchObject({
			inApp: true,
			push: false,
			email: false,
		});
	});

	it("tells viewers when an upload is undone", async () => {
		const priya = await signUp();
		await anil.access.grant({
			target: { accountId: zerodha },
			email: priya.email,
			level: "view",
		});
		const applied = await anil.imports.apply({
			accountId: zerodha,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		vi.mocked(tbus.publish).mockClear();
		await anil.imports.undo({ batchId: applied.batchId });
		await vi.waitFor(() =>
			expect(sentTo(priya.id, "upload_undone")).toHaveLength(1),
		);
		expect(sentTo(priya.id, "upload_undone")[0]?.body).toContain(
			"tradebook.csv",
		);
	});

	it("follows the person's choices, and sends nothing when every channel is off", async () => {
		const priya = await signUp();
		await priya.notifications.setPreferences({
			statement_added: { inApp: false },
			upload_undone: { email: true },
		});
		expect(await priya.notifications.preferences()).toEqual({
			statement_added: { inApp: false },
			upload_undone: { email: true },
		});
		await notify([priya.id], "statement_added", {
			title: "t",
			body: "b",
			path: "/",
		});
		await notify([priya.id, priya.id, null], "upload_undone", {
			title: "t",
			body: "b",
			path: "/",
		});
		expect(sentTo(priya.id, "statement_added")).toHaveLength(0);
		expect(sentTo(priya.id, "upload_undone")).toEqual([
			expect.objectContaining({ inApp: true, email: true, push: false }),
		]);
	});

	it("pushes only to a person with a live push address", async () => {
		const priya = await signUp();
		const now = Date.now();
		await db.devices.create({
			userId: priya.id,
			deviceKey: "k1",
			platform: "android",
			fcmToken: "token-1",
			firstSeenAt: now,
			lastSeenAt: now,
		});
		await notify([priya.id], "questions_waiting", {
			title: "t",
			body: "b",
			path: "/",
		});
		expect(sentTo(priya.id, "questions_waiting")[0]?.push).toBe(true);
	});

	it("refuses choices for kinds or channels that do not exist", async () => {
		const choices: Record<string, { push: boolean }> = {
			nonsense: { push: true },
		};
		await expect(anil.notifications.setPreferences(choices)).rejects.toThrow();
	});
});
