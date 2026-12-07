import { db } from "@backend/db/db";
import { openBytes } from "@backend/lib/file_box";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { sealOldStatements } from "@backend/modules/imports/services/seal_files.imports.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it } from "vitest";

// Uploaded statements are kept sealed: the database alone never shows one.

const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	"ALPHAX,INESF1A01011,2025-09-04,NSE,EQ,EQ,buy,false,10.000000,100.000000,TS1,OS1,2025-09-04T10:00:00",
].join("\n");

describe("statements at rest", () => {
	let account: string;
	let imports: RouterClient<typeof importsRouter>;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		imports = createRouterClient(importsRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Anil" })).id;
		account = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
	});

	it("keeps an upload sealed, and opens it back to the very bytes uploaded", async () => {
		await imports.apply({
			accountId: account,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		const file = await db.importFiles
			.where({ accountId: account })
			.select("content", "sealed")
			.take();
		expect(file.sealed).toBe(true);
		expect(Buffer.from(file.content).toString("utf8")).not.toContain("ALPHAX");
		expect(openBytes(file.content).toString("utf8")).toBe(TRADEBOOK);
	});

	it("seals the files kept before, once", async () => {
		await imports.apply({
			accountId: account,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		// As a file kept before sealing would be.
		await db.importFiles
			.where({ accountId: account })
			.update({ content: Buffer.from(TRADEBOOK), sealed: false });
		expect(await sealOldStatements()).toBeGreaterThanOrEqual(1);
		const file = await db.importFiles
			.where({ accountId: account })
			.select("content", "sealed")
			.take();
		expect(file.sealed).toBe(true);
		expect(openBytes(file.content).toString("utf8")).toBe(TRADEBOOK);
		expect(await sealOldStatements()).toBe(0);
	});
});
