import { underLock } from "@backend/cron_jobs/under_lock.cron";
import { db } from "@backend/db/db";
import { tbus } from "@backend/events/tbus";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import {
	buildTeamDigest,
	sendTeamDigest,
} from "@backend/modules/team/services/digest.team.service";
import {
	jobSource,
	recordSource,
	watchSource,
} from "@backend/modules/team/services/health.team.service";
import { teamRouter } from "@backend/modules/team/team.router";
import { defaultContext } from "@backend/test/setup";
import { signUpSuperadmin } from "@backend/test/utils/corporate_actions.utils";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// What Kosh's team (the superadmins in SUPER_ADMIN_EMAILS) is told: a source
// or job that stopped working, at once; everything waiting on them, once a
// day. The bus is mocked in tests, so each message is read off what was
// published to it.

type Sent = {
	userId: string;
	kind: string;
	title: string;
	body: string;
	email: boolean;
};
const isSent = (value: unknown): value is Sent =>
	typeof value === "object" &&
	value !== null &&
	"userId" in value &&
	"kind" in value;
const sent = (kind: string): Sent[] =>
	vi
		.mocked(tbus.publish)
		.mock.calls.map(([event]) =>
			typeof event === "object" && event !== null && "data" in event
				? event.data
				: null,
		)
		.filter(isSent)
		.filter((m) => m.kind === kind);

const health = (source: string) =>
	db.sourceHealth
		.where({ source })
		.select("ok", "failures", "lastError", "alertedAt")
		.takeOptional();

describe("Kosh's team", () => {
	let boss: string;
	let bossTeam: Awaited<ReturnType<typeof signUpSuperadmin>>["team"];

	beforeEach(async () => {
		vi.mocked(tbus.publish).mockClear();
		const signedIn = await signUpSuperadmin("superadmin-team@kosh.test");
		boss = signedIn.id;
		bossTeam = signedIn.team;
	});

	it("shows the team every source and job, failing first, and no one else", async () => {
		await recordSource("fund_prices", []);
		await recordSource("nse_prices", ["NSE answered 503 for 2025-01-01"]);
		const feeds = await bossTeam.feeds();
		const mine = feeds.sources.filter((s) =>
			["fund_prices", "nse_prices"].includes(s.source),
		);
		expect(mine).toMatchObject([
			{
				source: "nse_prices",
				name: "NSE’s daily price files",
				kind: "source",
				ok: false,
				failures: 1,
				lastError: "NSE answered 503 for 2025-01-01",
			},
			{ source: "fund_prices", ok: true, failures: 0 },
		]);
		expect(
			feeds.sources.findIndex((s) => s.source === "nse_prices"),
		).toBeLessThan(feeds.sources.findIndex((s) => s.source === "fund_prices"));

		if (!defaultContext) throw new Error("defaultContext not initialized");
		const someone = createRouterClient(teamRouter, { context: defaultContext });
		await expect(someone.feeds()).rejects.toMatchObject({ status: 403 });
	});

	it("tells the team once when a source fails twice running, and again only after it worked", async () => {
		await recordSource("nse_prices", ["NSE answered 503 for 2025-01-01"]);
		expect(sent("team_alert")).toEqual([]); // Once is often just the network.

		await recordSource("nse_prices", ["NSE answered 503 for 2025-01-02"]);
		await recordSource("nse_prices", ["NSE answered 503 for 2025-01-03"]);
		expect(sent("team_alert")).toMatchObject([
			{
				userId: boss,
				title: "NSE’s daily price files stopped working",
				body: "Failed 2 times running. Last error: NSE answered 503 for 2025-01-02",
				email: true,
			},
		]);

		await recordSource("nse_prices", []);
		expect(await health("nse_prices")).toEqual({
			ok: true,
			failures: 0,
			lastError: null,
			alertedAt: null,
		});
		await recordSource("nse_prices", ["NSE answered 403"]);
		await recordSource("nse_prices", ["NSE answered 403"]);
		expect(sent("team_alert")).toHaveLength(2);
		// Only the team hears of it.
		expect(sent("team_alert").every((m) => m.userId === boss)).toBe(true);
	});

	it("counts only a step's own problems, or the error it threw, against its source", async () => {
		const problems = ["AMFI answered 500"];
		await watchSource("share_list", problems, async () => {});
		expect(await health("share_list")).toMatchObject({ ok: true });

		await expect(
			watchSource("share_list", problems, async () => {
				throw new Error("socket hang up");
			}),
		).rejects.toThrow("socket hang up");
		expect(await health("share_list")).toMatchObject({
			ok: false,
			lastError: "socket hang up",
		});
	});

	it("keeps a scheduled job's failure though its work is rolled back", async () => {
		const LOCK = 823_401_101_999n;
		const fails = () =>
			underLock(LOCK, "Test job", async () => {
				await recordSource("fund_prices", []); // rolled back with the run
				throw new Error("relation does not exist");
			});
		await fails();
		await fails();
		expect(await health(jobSource("Test job"))).toMatchObject({
			ok: false,
			failures: 2,
			lastError: "relation does not exist",
		});
		expect(await health("fund_prices")).toBeUndefined();
		expect(sent("team_alert")).toMatchObject([
			{ title: "The “Test job” job stopped working" },
		]);
	});

	it("sends one list a day of everything waiting on the team, and nothing when nothing waits", async () => {
		expect(await sendTeamDigest("2025-01-10")).toBe(0);
		expect(sent("team_digest")).toEqual([]);

		// A family holds two shares: one priced until 2 Jan, one Kosh has no price for.
		if (!defaultContext) throw new Error("defaultContext not initialized");
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const person = (await portfolio.createPerson({ displayName: "Anil" })).id;
		const account = (
			await portfolio.createAccount({
				personId: person,
				broker: "zerodha",
				label: "Anil · Zerodha",
			})
		).id;
		const tradebook = [
			"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
			"ALPHAX,INETC1A01011,2024-12-02,NSE,EQ,EQ,buy,false,10,100,T1,O1,2024-12-02T10:00:00",
			"BETAX,INETC2B01012,2024-12-02,NSE,EQ,EQ,buy,false,5,50,T2,O2,2024-12-02T10:00:00",
		].join("\n");
		await createRouterClient(importsRouter, { context }).apply({
			accountId: account,
			fileName: "tb.csv",
			contentBase64: Buffer.from(tradebook).toString("base64"),
		});
		const alphax = (
			await db.instruments.where({ isin: "INETC1A01011" }).select("id").take()
		).id;
		await db.priceBars.create({
			instrumentId: alphax,
			barDate: "2025-01-02",
			close: "110",
			source: "nse",
		});
		await db.corporateActions.create({
			instrumentId: alphax,
			actionType: "bonus",
			exDate: "2025-01-06",
			quantityFactor: "2",
			rawText: "Bonus 1:1",
			confidence: "high",
			source: "nse",
			state: "review",
			stateReason: "Waiting for a second source",
		});
		await recordSource("broker:Dhan", ["Dhan didn’t answer properly: 500"]);

		const digest = await buildTeamDigest("2025-01-10");
		expect(digest?.title).toBe("4 things wait for Kosh’s team");
		expect(digest?.body.split("\n")).toEqual([
			"1 corporate action to decide: ALPHAX bonus.",
			expect.stringMatching(
				/^Dhan’s API failing since .* \(1 try\): Dhan didn’t answer properly: 500\.$/,
			),
			"No new NSE prices since 2 Jan.",
			"1 held share has no price source: BETAX.",
		]);
		// No amounts and no one's name.
		expect(digest?.body).not.toMatch(/₹|Anil/);

		expect(await sendTeamDigest("2025-01-10")).toBe(4);
		expect(await sendTeamDigest("2025-01-10")).toBe(0); // Once a day, however many servers.
		expect(sent("team_digest")).toMatchObject([
			{ userId: boss, title: "4 things wait for Kosh’s team", email: true },
		]);
	});
});
