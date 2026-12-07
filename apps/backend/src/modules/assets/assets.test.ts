import { db } from "@backend/db/db";
import { assetsRouter } from "@backend/modules/assets/assets.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { assetValues } from "@backend/modules/metrics/services/assets.metrics";
import {
	dayRange,
	useFixedToday,
} from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { xirr } from "@connected-repo/finance-math/xirr";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// A fixed deposit entered by hand ("today" is 1 Jan 2025):
//   1 Jan 2024  ₹1,00,000 put in
//   1 Jul       valued at ₹1,04,000
//   2 Jul       another ₹50,000 put in   → worth ₹1,54,000 until the next value
//   1 Oct       ₹2,000 interest paid out → still worth ₹1,54,000
//  31 Dec       valued at ₹1,60,000

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	assets: createRouterClient(assetsRouter, { context }),
	money: createRouterClient(moneyRouter, { context }),
});

async function signUp() {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

describe("assetValues", () => {
	it("carries the newest value, moved by money in and out since, and leaves income out", () => {
		const dates = dayRange("2024-01-01", "2024-01-06");
		const values = assetValues(dates, [
			{ id: "a", kind: "in", date: "2024-01-01", amount: 100 },
			{ id: "b", kind: "value", date: "2024-01-02", amount: 110 },
			{ id: "c", kind: "in", date: "2024-01-03", amount: 50 },
			{ id: "d", kind: "income", date: "2024-01-04", amount: 5 },
			{ id: "e", kind: "out", date: "2024-01-05", amount: 60 },
			// Put in and valued the same day: the value already counts the money.
			{ id: "f", kind: "in", date: "2024-01-06", amount: 10 },
			{ id: "g", kind: "value", date: "2024-01-06", amount: 120 },
		]);
		expect([...values]).toEqual([100, 110, 160, 160, 100, 120]);
	});
});

describe("Hand-entered assets", () => {
	let anil: ReturnType<typeof as>;
	let deposit: string;
	let unfix: () => void;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		const holder = (await anil.portfolio.createPerson({ displayName: "Anil" }))
			.id;
		deposit = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				assetKind: "fixed_deposit",
				label: "SBI fixed deposit",
			})
		).id;
		for (const [kind, date, amount] of [
			["in", "2024-01-01", 100000],
			["value", "2024-07-01", 104000],
			["in", "2024-07-02", 50000],
			["income", "2024-10-01", 2000],
			["value", "2024-12-31", 160000],
		] as const)
			await anil.assets.add({ accountId: deposit, kind, date, amount });
	});
	afterEach(() => unfix());

	const scope = () => ({
		scope: { kind: "account" as const, id: deposit },
		period: "all" as const,
	});

	it("is kept as an account with no broker, and lists what was entered", async () => {
		const row = await db.brokerAccounts
			.where({ id: deposit })
			.select("broker", "assetKind")
			.take();
		expect(row).toEqual({ broker: "manual", assetKind: "fixed_deposit" });
		const list = await anil.assets.entries({ accountId: deposit });
		expect(list.kind).toBe("fixed_deposit");
		expect(list.valuedOn).toBe("2024-12-31");
		expect(list.entries.map((e) => [e.kind, e.date, e.amount])).toEqual([
			["value", "2024-12-31", "160000.00"],
			["income", "2024-10-01", "2000.00"],
			["in", "2024-07-02", "50000.00"],
			["value", "2024-07-01", "104000.00"],
			["in", "2024-01-01", "100000.00"],
		]);
		const directory = await anil.portfolio.directory();
		expect(directory.accounts.find((a) => a.id === deposit)?.assetKind).toBe(
			"fixed_deposit",
		);
	});

	it("works out its return from the money in and out and the value entered", async () => {
		const r = await anil.money.returns(scope());
		expect(r.value).toBe("160000.00");
		expect(r.moved.putIn).toBe("150000.00");
		expect(r.moved.takenOut).toBe("2000.00");
		expect(r.moved.interest).toBe("2000.00");
		const expected = xirr([
			{ date: "2024-01-01", amount: -100000 },
			{ date: "2024-07-02", amount: -50000 },
			{ date: "2024-10-01", amount: 2000 },
			{ date: "2025-01-01", amount: 160000 },
		]);
		if (expected.status !== "converged")
			throw new Error("fixture should have a return");
		expect(r.xirr).toBeCloseTo(expected.rate, 6);
		expect(r.flags.unpricedHoldings).toBe(0);
	});

	it("shows in Holdings as one line, valued on the day it was last entered", async () => {
		const h = await anil.money.holdings({ ...scope(), period: "all" });
		expect(h.total).toBe("160000.00");
		expect(h.byClass).toEqual([
			{ assetClass: "deposits", value: "160000.00", weight: 1 },
		]);
		expect(h.flags.unpricedHoldings).toBe(0);
		expect(h.pricesAsOf).toBeNull();
		const [line] = h.holdings;
		expect(line).toMatchObject({
			instrumentId: `asset:${deposit}`,
			name: "SBI fixed deposit",
			invested: "150000.00",
			gain: "12000.00",
			asset: {
				accountId: deposit,
				kind: "fixed_deposit",
				valuedOn: "2024-12-31",
			},
		});
	});

	it("gives no return before a value is entered", async () => {
		const holder = (await anil.portfolio.createPerson({ displayName: "Riya" }))
			.id;
		const bond = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				assetKind: "bond",
				label: "REC bond",
			})
		).id;
		await anil.assets.add({
			accountId: bond,
			kind: "in",
			date: "2024-06-01",
			amount: 50000,
		});
		const h = await anil.money.holdings({
			scope: { kind: "account", id: bond },
			period: "all",
		});
		expect(h.holdings[0]).toMatchObject({
			value: "50000.00",
			xirr: null,
			effect: null,
			asset: { valuedOn: null },
		});
	});

	it("follows a removed entry", async () => {
		const list = await anil.assets.entries({ accountId: deposit });
		const last = list.entries[0];
		if (!last) throw new Error("no entries");
		await anil.assets.remove({ entryId: last.id });
		// Back to the July value plus the ₹50,000 put in after it.
		expect((await anil.money.returns(scope())).value).toBe("154000.00");
	});

	it("is read by anyone who can see it, changed only by editors", async () => {
		const viewer = await signUp();
		const editor = await signUp();
		const stranger = await signUp();
		await anil.access.grant({
			target: { accountId: deposit },
			email: viewer.email,
			level: "view",
		});
		await anil.access.grant({
			target: { accountId: deposit },
			email: editor.email,
			level: "edit",
		});

		expect(
			(await viewer.assets.entries({ accountId: deposit })).entries,
		).toHaveLength(5);
		await expect(
			viewer.assets.add({
				accountId: deposit,
				kind: "in",
				date: "2024-12-01",
				amount: 1,
			}),
		).rejects.toMatchObject({ status: 403 });
		const entryId =
			(await viewer.assets.entries({ accountId: deposit })).entries[0]?.id ??
			"";
		await expect(viewer.assets.remove({ entryId })).rejects.toMatchObject({
			status: 403,
		});

		await editor.assets.add({
			accountId: deposit,
			kind: "in",
			date: "2024-12-01",
			amount: 1,
		});
		expect(
			(await editor.assets.entries({ accountId: deposit })).entries,
		).toHaveLength(6);

		// Someone it is not shared with cannot tell it is there.
		await expect(
			stranger.assets.entries({ accountId: deposit }),
		).rejects.toMatchObject({
			status: 404,
		});
		await expect(stranger.assets.remove({ entryId })).rejects.toMatchObject({
			status: 404,
		});
		await expect(
			stranger.assets.add({
				accountId: deposit,
				kind: "in",
				date: "2024-12-01",
				amount: 1,
			}),
		).rejects.toMatchObject({ status: 404 });
		expect(
			(await anil.assets.entries({ accountId: deposit })).entries,
		).toHaveLength(6);
	});

	it("refuses entries on an account a broker reports, and money in of nothing", async () => {
		const holder = (await anil.portfolio.createPerson({ displayName: "Riya" }))
			.id;
		const broker = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Riya",
			})
		).id;
		await expect(
			anil.assets.add({
				accountId: broker,
				kind: "in",
				date: "2024-12-01",
				amount: 5,
			}),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			anil.assets.entries({ accountId: broker }),
		).rejects.toMatchObject({
			status: 404,
		});
		await expect(
			anil.assets.add({
				accountId: deposit,
				kind: "in",
				date: "2024-12-01",
				amount: 0,
			}),
		).rejects.toThrow();
	});
});
