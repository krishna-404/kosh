import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "@backend/db/db";
import { describe, expect, it } from "vitest";
import {
	decideNovuSync,
	recordNovuSync,
	workflowCodeFingerprint,
} from "./sync_state";

const fixture = (files: Record<string, string>) => {
	const root = mkdtempSync(path.join(tmpdir(), "novu-fp-"));
	mkdirSync(path.join(root, "workflows"));
	mkdirSync(path.join(root, "lib"));
	for (const [name, body] of Object.entries(files))
		writeFileSync(path.join(root, name), body);
	return root;
};

describe("When a deploy syncs the Novu workflows", () => {
	it("fingerprints the workflow code, not its tests or maps", () => {
		const base = {
			"workflows/a.workflow.js": "export const a = 1;",
			"lib/html.js": "export const b = 2;",
		};
		const one = workflowCodeFingerprint(fixture(base));
		expect(workflowCodeFingerprint(fixture(base))).toBe(one);
		expect(
			workflowCodeFingerprint(
				fixture({
					...base,
					"workflows/a.test.js": "x",
					"lib/html.js.map": "y",
				}),
			),
		).toBe(one);
		expect(
			workflowCodeFingerprint(
				fixture({ ...base, "lib/html.js": "export const b = 3;" }),
			),
		).not.toBe(one);
	});

	it("fingerprints a folder without lib/ (kosh has none yet)", () => {
		const root = mkdtempSync(path.join(tmpdir(), "novu-fp-"));
		mkdirSync(path.join(root, "workflows"));
		writeFileSync(path.join(root, "workflows/a.workflow.js"), "x");
		expect(workflowCodeFingerprint(root)).toMatch(/^[0-9a-f]{64}$/);
	});

	it("records what it synced; without Novu to ask it always syncs, to be safe", async () => {
		const decision = await decideNovuSync();
		expect(decision.shouldSync).toBe(true);
		await recordNovuSync(decision.fingerprint);
		const stored = await db.settings.where({ key: "novu.sync" }).get("value");
		expect(stored).toMatchObject({ fingerprint: decision.fingerprint });
	});
});
