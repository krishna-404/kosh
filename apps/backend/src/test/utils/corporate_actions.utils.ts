import { db } from "@backend/db/db";
import { corporateActionsRouter } from "@backend/modules/corporate-actions/corporate_actions.router";
import { explainCredits } from "@backend/modules/corporate-actions/services/credits.corporate_actions.service";
import {
	forgetFeedReads,
	syncCorporateActionFeed,
} from "@backend/modules/corporate-actions/services/feed.corporate_actions.service";
import { fetchSwapFilings } from "@backend/modules/corporate-actions/services/filings.corporate_actions.service";
import { proposeSwaps } from "@backend/modules/corporate-actions/services/swaps.corporate_actions.service";
import { verifyActions } from "@backend/modules/corporate-actions/services/verify.corporate_actions.service";
import { settleDividends } from "@backend/modules/dividends/services/dividends.service";
import type { FetchedFile } from "@backend/modules/market-data/services/fetcher.market";
import { sectorsRouter } from "@backend/modules/sectors/sectors.router";
import { teamRouter } from "@backend/modules/team/team.router";
import {
	createUserAndLogin,
	userLogin,
} from "@backend/test/utils/user-auth.utils";
import { feedDate } from "@connected-repo/corporate-actions/announcement";
import { createRouterClient } from "@orpc/server";

/** One row of NSE's corporate-actions feed, as the made-up exchange publishes it. */
export interface Announcement {
	symbol: string;
	isin: string;
	subject: string;
	exDate: string;
	recDate?: string;
}

/** One of a company's announcements to NSE, as its announcements API lists it. */
export interface CompanyFiling {
	an_dt: string;
	desc: string;
	attchmntText: string;
	sm_isin: string;
}

/**
 * NSE's feed, made up: answers a month's request with the announcements
 * whose ex-date falls in that month — as the real feed does — and a company's
 * announcements with `filings()[symbol]`. Anything else was "not published".
 */
export const fakeExchange =
	(
		announcements: () => Announcement[],
		filings: () => Record<string, CompanyFiling[]> = () => ({}),
	) =>
	async (url: string): Promise<FetchedFile> => {
		const company = /corporate-announcements\?.*symbol=([^&]+)/.exec(url);
		if (company)
			return {
				status: 200,
				bytes: Buffer.from(
					JSON.stringify(
						filings()[decodeURIComponent(company[1] as string)] ?? [],
					),
				),
			};
		const asked =
			/corporates-corporateActions.*from_date=\d{2}-(\d{2})-(\d{4})/.exec(url);
		if (!asked) return { status: 404, bytes: Buffer.alloc(0) };
		const month = `${asked[2]}-${asked[1]}`;
		const rows = announcements().filter((a) =>
			feedDate(a.exDate)?.startsWith(month),
		);
		return { status: 200, bytes: Buffer.from(JSON.stringify(rows)) };
	};

/** What the server's market sync does for corporate actions, without the price files. */
export async function syncCorporateActions(today = "2025-01-01") {
	const problems: string[] = [];
	await db.providerPayloads
		.where({ source: "nse_corp_actions_month" })
		.delete();
	forgetFeedReads();
	const feed = await syncCorporateActionFeed(today, problems);
	if (problems.length > 0) throw new Error(problems.join("; "));
	const verified = await verifyActions();
	await explainCredits();
	const swaps = await proposeSwaps();
	const filings = await fetchSwapFilings(today, problems);
	if (problems.length > 0) throw new Error(problems.join("; "));
	const again = swaps + filings > 0 ? await verifyActions() : null;
	return {
		found: feed.stored,
		applied: verified.nowApplying + (again?.nowApplying ?? 0),
		dividends: await settleDividends(),
	};
}

/** The superadmin addresses `.env.test` lists, one per test file that needs one. */
type SuperadminAddress =
	| "superadmin-actions@kosh.test"
	| "superadmin-announcements@kosh.test"
	| "superadmin-team@kosh.test"
	| "superadmin-sectors@kosh.test";

/**
 * A superadmin `.env.test` names, with the review desk. Each test file takes
 * an address of its own: files run side by side, each in one transaction, so
 * two signing up the same address wait on each other — and deadlock when one
 * also holds a row (a stored feed page) the other is about to write.
 */
export async function signUpSuperadmin(email: SuperadminAddress) {
	const first = await createUserAndLogin({ email });
	await db.users.where({ id: first.user.id }).update({ emailVerified: true });
	// A fresh sign-in, so the session carries the confirmed address.
	const session = await userLogin({
		email,
		password: "password123",
	});
	return {
		id: session.user.id,
		actions: createRouterClient(corporateActionsRouter, { context: session }),
		team: createRouterClient(teamRouter, { context: session }),
		sectors: createRouterClient(sectorsRouter, { context: session }),
	};
}
