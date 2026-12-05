import { readFileSync } from "node:fs";
import path from "node:path";

// Both paths are apps/backend/<file>, from src/utils (tsx) and dist/utils (node).
// The Docker build writes the short commit SHA to BUILD_SHA (see apps/backend/Dockerfile).
const BACKEND_ROOT = path.resolve(__dirname, "../..");

const readFile = (name: string): string | undefined => {
	try {
		return readFileSync(path.join(BACKEND_ROOT, name), "utf8").trim();
	} catch {
		return undefined;
	}
};

const packageVersion = (): string => {
	const raw = readFile("package.json");
	if (!raw) return "unknown";
	const parsed: unknown = JSON.parse(raw);
	return typeof parsed === "object" &&
		parsed !== null &&
		"version" in parsed &&
		typeof parsed.version === "string"
		? parsed.version
		: "unknown";
};

/** The commit this image was built from, or the package version outside a Docker build. */
const buildVersion = (): string => {
	const sha = readFile("BUILD_SHA");
	return sha && sha !== "nogit" ? sha : packageVersion();
};

/** Sentry release name, `<service>@<commit>`: the same shape the frontend uses. */
export const buildRelease = (serviceName: string): string =>
	`${serviceName}@${buildVersion()}`;
