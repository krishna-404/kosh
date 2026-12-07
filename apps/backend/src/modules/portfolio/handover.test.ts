import { db } from "@backend/db/db";
import { activityRouter } from "@backend/modules/activity/activity.router";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { handoverRouter } from "@backend/modules/portfolio/handover.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it } from "vitest";

// Handing an account, or all of a holder's accounts, to someone else in one
// step they agree to. Drives the real routers as each person.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	email: context.user.email as string,
	id: context.user.id,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	handovers: createRouterClient(handoverRouter, { context }),
	activity: createRouterClient(activityRouter, { context }),
});
type Person = ReturnType<typeof as>;

async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	session.user.emailVerified = true;
	return as(session);
}

const levels = async (who: Person) =>
	Object.fromEntries(
		(await who.portfolio.directory()).accounts.map((a) => [a.id, a.myLevel]),
	);

describe("Hand over", () => {
	let anil: Person;
	let sunita: Person;
	let holderId: string;
	let zerodha: string;
	let groww: string;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		defaultContext.user.emailVerified = true;
		anil = as(defaultContext);
		sunita = await signUp();
		holderId = (await anil.portfolio.createPerson({ displayName: "Anil" })).id;
		zerodha = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
		groww = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "groww",
				label: "Anil Groww",
			})
		).id;
	});

	it("makes the person it is for an owner of every account, and steps the giver off", async () => {
		const { handoverId } = await anil.handovers.offer({
			target: { personId: holderId },
			email: sunita.email,
			keepView: false,
		});

		// Nothing changes until they accept; both see the offer.
		expect(await levels(sunita)).toEqual({});
		const [incoming] = await sunita.handovers.list();
		expect(incoming).toMatchObject({
			id: handoverId,
			direction: "in",
			target: { kind: "holder", id: holderId, label: "Anil" },
			keepView: false,
		});
		expect((await anil.handovers.list())[0]).toMatchObject({
			direction: "out",
		});

		await sunita.handovers.accept({ handoverId });

		expect(await levels(sunita)).toEqual({
			[zerodha]: "owner",
			[groww]: "owner",
		});
		expect(await levels(anil)).toEqual({});
		expect(await sunita.handovers.list()).toEqual([]);
		const ended = await db.accessGrants
			.where({ userId: anil.id, personId: holderId })
			.select("endReason")
			.take();
		expect(ended.endReason).toBe("handed_over");
	});

	it("leaves the giver View when they asked to keep it", async () => {
		const { handoverId } = await anil.handovers.offer({
			target: { personId: holderId },
			email: sunita.email,
			keepView: true,
		});
		await sunita.handovers.accept({ handoverId });
		expect(await levels(anil)).toEqual({ [zerodha]: "view", [groww]: "view" });
		expect(await levels(sunita)).toEqual({
			[zerodha]: "owner",
			[groww]: "owner",
		});

		// Activity tells it once, as a hand-over, not as two shares.
		const access = (await sunita.activity.list({})).items.filter(
			(i) => i.kind !== "holder_added" && i.kind !== "account_added",
		);
		expect(
			access.map((i) => [i.kind, i.actor?.isMe, i.subject?.isMe, i.detail]),
		).toEqual([["handed_over", false, true, "kept View"]]);
		// The giver, now only able to view, reads the same line about themselves.
		const his = (await anil.activity.list({})).items.filter(
			(i) => i.kind === "handed_over",
		);
		expect(his.map((i) => [i.actor?.isMe, i.subject?.isMe, i.detail])).toEqual([
			[true, false, "kept View"],
		]);
	});

	it("hands over one account owned on its own, and leaves everyone else's access alone", async () => {
		const ramesh = await signUp();
		await anil.access.grant({
			target: { accountId: groww },
			email: ramesh.email,
			level: "owner",
		});
		await anil.access.grant({
			target: { accountId: groww },
			email: sunita.email,
			level: "view",
		});
		const { handoverId } = await ramesh.handovers.offer({
			target: { accountId: groww },
			email: sunita.email,
			keepView: false,
		});
		await sunita.handovers.accept({ handoverId });

		expect(await levels(sunita)).toEqual({ [groww]: "owner" });
		expect(await levels(ramesh)).toEqual({});
		expect(await levels(anil)).toEqual({
			[zerodha]: "owner",
			[groww]: "owner",
		});
	});

	it("refuses an account owned only through its holder", async () => {
		await expect(
			anil.handovers.offer({
				target: { accountId: zerodha },
				email: sunita.email,
				keepView: false,
			}),
		).rejects.toMatchObject({
			code: "CONFLICT",
			data: { code: "THROUGH_HOLDER" },
		});
	});

	it("needs an owner, and a person on Kosh who is not already one", async () => {
		const vikram = await signUp();
		await anil.access.grant({
			target: { accountId: groww },
			email: vikram.email,
			level: "edit",
		});
		await expect(
			vikram.handovers.offer({
				target: { accountId: groww },
				email: sunita.email,
				keepView: false,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		// A stranger cannot tell the account exists.
		await expect(
			sunita.handovers.offer({
				target: { accountId: zerodha },
				email: vikram.email,
				keepView: false,
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });

		const offer = (email: string) =>
			anil.handovers.offer({
				target: { personId: holderId },
				email,
				keepView: false,
			});
		await expect(offer("nobody@example.com")).rejects.toMatchObject({
			data: { code: "NOT_ON_KOSH" },
		});
		await expect(offer(anil.email)).rejects.toMatchObject({
			data: { code: "SELF" },
		});
		await anil.access.grant({
			target: { personId: holderId },
			email: sunita.email,
			level: "owner",
		});
		await expect(offer(sunita.email)).rejects.toMatchObject({
			data: { code: "ALREADY_OWNER" },
		});
	});

	it("can be declined or taken back, and only by the right side", async () => {
		const first = await anil.handovers.offer({
			target: { personId: holderId },
			email: sunita.email,
			keepView: false,
		});
		// Only the person it is for answers it; the giver only cancels it.
		await expect(anil.handovers.accept(first)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		await expect(sunita.handovers.cancel(first)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		await sunita.handovers.decline(first);
		await expect(sunita.handovers.accept(first)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});

		const second = await anil.handovers.offer({
			target: { personId: holderId },
			email: sunita.email,
			keepView: false,
		});
		await anil.handovers.cancel(second);
		await expect(sunita.handovers.accept(second)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		expect(await levels(anil)).toEqual({
			[zerodha]: "owner",
			[groww]: "owner",
		});
		expect(await levels(sunita)).toEqual({});
	});

	it("keeps one offer per target, and lets an old one lapse", async () => {
		const ramesh = await signUp();
		const first = await anil.handovers.offer({
			target: { personId: holderId },
			email: sunita.email,
			keepView: false,
		});
		await anil.handovers.offer({
			target: { personId: holderId },
			email: ramesh.email,
			keepView: false,
		});
		expect(await sunita.handovers.list()).toEqual([]);
		await expect(sunita.handovers.accept(first)).rejects.toMatchObject({
			code: "NOT_FOUND",
		});

		const [open] = await ramesh.handovers.list();
		if (!open) throw new Error("expected the newer offer");
		await db.handovers
			.where({ id: open.id })
			.update({ expiresAt: Date.now() - 1000 });
		await expect(
			ramesh.handovers.accept({ handoverId: open.id }),
		).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("comes to nothing if the giver stopped being an owner meanwhile", async () => {
		await anil.access.grant({
			target: { personId: holderId },
			email: sunita.email,
			level: "owner",
		});
		const ramesh = await signUp();
		const { handoverId } = await anil.handovers.offer({
			target: { personId: holderId },
			email: ramesh.email,
			keepView: false,
		});
		const mine = (
			await anil.access.list({ personId: holderId })
		).holderWide.find((e) => e.email === anil.email);
		if (!mine) throw new Error("expected the creator's grant");
		await anil.access.revoke({ grantId: mine.grantId });
		await expect(ramesh.handovers.accept({ handoverId })).rejects.toMatchObject(
			{
				data: { code: "GIVER_GONE" },
			},
		);
		expect(await levels(ramesh)).toEqual({});
	});
});
