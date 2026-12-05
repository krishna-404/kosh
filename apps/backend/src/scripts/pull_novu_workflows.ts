import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { env } from "@backend/configs/env.config";
import { workflowCodeFingerprint } from "@backend/novu/sync_state";
import { novuWorkflows } from "@backend/novu/workflows/index";

/**
 * Pulls every workflow as Novu has it now (ported from mypropinfo): its steps,
 * the control values edited in the dashboard, preferences, who changed it
 * last and when. Run it before changing anything in `src/novu/`: the next
 * deploy with changed workflow code syncs the code over whatever was
 * edited in the dashboard, so those edits must be carried into the code
 * first.
 *
 * Needs NOVU_API_URL, and the key either as NOVU_SECRET_KEY or added on the
 * way out by the environment's network secret (`Authorization: ApiKey …`
 * for that host), in which case the key never reaches this process.
 * Usage: `yarn workspace @connected-repo/backend novu:pull` (it loads the
 * committed .env.test for the rest of the backend's settings, and sends
 * Node's fetch through HTTPS_PROXY where there is one). Writes
 * apps/backend/.novu-pull/<workflowId>.json (not committed).
 */
type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Novu answers either the body itself or `{ data: body }`. */
const unwrap = (body: unknown): Json => {
	if (isRecord(body) && isRecord(body.data)) return body.data;
	return isRecord(body) ? body : {};
};

const novuGet = async (apiUrl: string, pathname: string): Promise<Json> => {
	const headers: Record<string, string> = { accept: "application/json" };
	if (env.NOVU_SECRET_KEY)
		headers.authorization = `ApiKey ${env.NOVU_SECRET_KEY}`;
	const response = await fetch(new URL(pathname, apiUrl), { headers });
	if (!response.ok) {
		const hint =
			response.status === 401
				? " (no key reached Novu: set NOVU_SECRET_KEY, or a network secret with Authorization: ApiKey <secret>)"
				: "";
		throw new Error(`GET ${pathname}: ${response.status}${hint}`);
	}
	return unwrap(await response.json());
};

const text = (value: unknown): string =>
	typeof value === "string" ? value : "";

const main = async () => {
	const apiUrl = env.NOVU_API_URL;
	if (!apiUrl) {
		console.error(
			"NOVU_API_URL is not set (e.g. https://novu-api.c4elabs.com).",
		);
		process.exit(1);
	}
	const outDir = path.resolve(__dirname, "../../.novu-pull");
	mkdirSync(outDir, { recursive: true });
	const listed = await novuGet(apiUrl, "/v2/workflows?limit=100&offset=0");
	const summaries = (
		Array.isArray(listed.workflows) ? listed.workflows : []
	).filter(isRecord);
	const inCode = new Set(novuWorkflows.map((workflow) => workflow.id));
	console.info(`Novu ${apiUrl}: ${summaries.length} workflows`);
	console.info(
		`Code fingerprint: ${workflowCodeFingerprint(path.resolve(__dirname, "../novu"))}\n`,
	);
	const inNovu = new Set<string>();
	for (const summary of summaries) {
		const workflowId = text(summary.workflowId);
		if (!workflowId) continue;
		inNovu.add(workflowId);
		const workflow = await novuGet(
			apiUrl,
			`/v2/workflows/${encodeURIComponent(workflowId)}`,
		);
		writeFileSync(
			path.join(outDir, `${workflowId}.json`),
			`${JSON.stringify(workflow, null, 2)}\n`,
		);
		const steps = (Array.isArray(workflow.steps) ? workflow.steps : []).filter(
			isRecord,
		);
		const updatedBy = isRecord(workflow.updatedBy)
			? [text(workflow.updatedBy.firstName), text(workflow.updatedBy.lastName)]
					.filter(Boolean)
					.join(" ")
			: "";
		const withControls = steps.filter((step) => {
			const values =
				isRecord(step.controls) && isRecord(step.controls.values)
					? step.controls.values
					: step.controlValues;
			return isRecord(values) && Object.keys(values).length > 0;
		});
		console.info(
			[
				`${workflowId}${inCode.has(workflowId) ? "" : "  (not in code)"}`,
				`  updated ${text(workflow.updatedAt)}${updatedBy ? ` by ${updatedBy}` : ""}; origin ${text(workflow.origin)}`,
				`  steps: ${steps.map((step) => `${text(step.stepId)} (${text(step.type)})`).join(", ")}`,
				withControls.length > 0
					? `  control values set on: ${withControls.map((step) => text(step.stepId)).join(", ")}`
					: "  no control values set",
			].join("\n"),
		);
	}
	for (const id of inCode)
		if (!inNovu.has(id)) console.info(`${id}  (in code, not in Novu yet)`);
	console.info(`\nFull definitions in ${outDir}`);
};

main().catch((err: unknown) => {
	console.error(err instanceof Error ? err.message : err);
	process.exit(1);
});
