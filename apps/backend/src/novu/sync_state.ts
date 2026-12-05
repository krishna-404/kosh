import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { novu } from "@backend/configs/novu.config";
import { db } from "@backend/db/db";
import { logger } from "@backend/utils/logger.utils";
import { novuWorkflows } from "./workflows/index";

/**
 * When a deploy publishes the workflows to Novu (ported from mypropinfo,
 * where the owner decided it on 2026-11-05): only
 * when the workflow code changed since the last successful sync, or when
 * Novu lacks one of them (a new Novu environment, a workflow deleted there).
 * Otherwise an edit made by hand in the Novu dashboard survives every
 * restart; it is overwritten only by the next sync of changed code.
 *
 * The fingerprint is a hash of every file the workflows are built from
 * (`novu/workflows/`, `novu/lib/` when it exists), tests left out. The last
 * synced one is kept in the `settings` table under `novu.sync`.
 */
const STATE_KEY = "novu.sync";
const SOURCE_DIRS = ["workflows", "lib"];
const SOURCE_FILE = /\.(ts|js|mjs|cjs)$/;
const NOT_SOURCE = /(\.test\.|\.d\.ts$|\.map$)/;

const filesUnder = (dir: string): string[] =>
	(existsSync(dir) ? readdirSync(dir) : []).flatMap((name) => {
		const full = path.join(dir, name);
		if (statSync(full).isDirectory()) return filesUnder(full);
		return SOURCE_FILE.test(name) && !NOT_SOURCE.test(name) ? [full] : [];
	});

/** One hash over the workflows' own source, stable across machines for the same code. */
export const workflowCodeFingerprint = (root: string = __dirname): string => {
	const hash = createHash("sha256");
	const files = SOURCE_DIRS.flatMap((dir) => filesUnder(path.join(root, dir)))
		.map((file) => ({
			file,
			relative: path.relative(root, file).split(path.sep).join("/"),
		}))
		.sort((a, b) => a.relative.localeCompare(b.relative));
	for (const { file, relative } of files) {
		hash.update(relative);
		hash.update("\0");
		hash.update(readFileSync(file));
		hash.update("\0");
	}
	return hash.digest("hex");
};

type SyncState = { fingerprint: string; syncedAt: string };

const isSyncState = (value: unknown): value is SyncState =>
	typeof value === "object" &&
	value !== null &&
	"fingerprint" in value &&
	typeof value.fingerprint === "string" &&
	"syncedAt" in value &&
	typeof value.syncedAt === "string";

const lastSynced = async (): Promise<SyncState | null> => {
	const row = await db.settings
		.where({ key: STATE_KEY })
		.select("value")
		.takeOptional();
	return row && isSyncState(row.value) ? row.value : null;
};

/** The workflow ids Novu has in this environment, or null when it cannot be asked. */
const workflowIdsInNovu = async (): Promise<Set<string> | null> => {
	if (!novu) return null;
	try {
		const ids = new Set<string>();
		for (let offset = 0; ; offset += 100) {
			const page = await novu.workflows.list({ limit: 100, offset });
			for (const workflow of page.result.workflows)
				ids.add(workflow.workflowId);
			if (page.result.workflows.length < 100) break;
		}
		return ids;
	} catch (err) {
		logger.warn({ err }, "Novu workflow list failed; syncing to be safe");
		return null;
	}
};

type SyncDecision = {
	shouldSync: boolean;
	reason: string;
	fingerprint: string;
};

export const decideNovuSync = async (): Promise<SyncDecision> => {
	const fingerprint = workflowCodeFingerprint();
	const [state, inNovu] = await Promise.all([
		lastSynced(),
		workflowIdsInNovu(),
	]);
	const missing = inNovu
		? novuWorkflows.map((w) => w.id).filter((id) => !inNovu.has(id))
		: null;
	if (missing === null)
		return {
			shouldSync: true,
			reason: "Novu could not be asked which workflows it has",
			fingerprint,
		};
	if (missing.length > 0)
		return {
			shouldSync: true,
			reason: `missing in Novu: ${missing.join(", ")}`,
			fingerprint,
		};
	if (!state)
		return { shouldSync: true, reason: "no sync recorded yet", fingerprint };
	if (state.fingerprint !== fingerprint)
		return { shouldSync: true, reason: "workflow code changed", fingerprint };
	return {
		shouldSync: false,
		reason: `code unchanged since ${state.syncedAt}; dashboard edits kept`,
		fingerprint,
	};
};

export const recordNovuSync = async (fingerprint: string): Promise<void> => {
	const value: SyncState = { fingerprint, syncedAt: new Date().toISOString() };
	await db.settings
		.create({ key: STATE_KEY, value, updatedByUserId: null })
		.onConflict("key")
		.merge(["value", "updatedAt"]);
};
