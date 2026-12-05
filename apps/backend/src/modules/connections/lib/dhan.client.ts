import type {
	DhanHoldingJson,
	DhanLedgerJson,
	DhanTradeJson,
} from "@connected-repo/broker-parsers/dhan/api";

/**
 * The few DhanHQ v2 calls Kosh makes (docs.dhanhq.co/api/v2). All of them
 * read; Kosh never places, changes or cancels an order, so it needs no
 * static IP (Dhan requires one only for order placement) and no paid plan
 * (holdings, trade history and the ledger are in the free Trading APIs).
 *
 *   POST https://auth.dhan.co/app/generate-consent?client_id=…   headers app_id, app_secret
 *   GET  https://auth.dhan.co/login/consentApp-login?consentAppId=…   (the browser goes here)
 *   POST https://auth.dhan.co/app/consumeApp-consent?tokenId=…   headers app_id, app_secret
 *   GET  https://api.dhan.co/v2/RenewToken                     headers access-token, dhanClientId
 *   GET  https://api.dhan.co/v2/holdings
 *   GET  https://api.dhan.co/v2/trades/{from}/{to}/{page}     pages start at 0
 *   GET  https://api.dhan.co/v2/ledger?from-date=…&to-date=…
 *
 * Data calls are limited to 5 a second; Kosh spaces them out (`PAUSE_MS`).
 */

export const DHAN_AUTH = "https://auth.dhan.co";
export const DHAN_API = "https://api.dhan.co/v2";
const TIMEOUT_MS = 30_000;
export const PAUSE_MS = 250;

export type DhanFetch = (url: string, init: RequestInit) => Promise<Response>;
let doFetch: DhanFetch = (url, init) => fetch(url, init);
let pause = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Tests answer Dhan's calls themselves. */
export function setDhanFetchForTests(fake: DhanFetch | null): void {
	doFetch = fake ?? ((url, init) => fetch(url, init));
	pause = fake
		? async () => {}
		: (ms) => new Promise((resolve) => setTimeout(resolve, ms));
}

/** Dhan said no. `login` means the token or the key is no longer good: log in again. */
export class DhanError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code: string | null,
		readonly login: boolean,
	) {
		super(message);
		this.name = "DhanError";
	}
}

// Dhan's error codes that mean "the credentials are no good" (annexure:
// DH-901 invalid authentication, DH-902 no access, DH-808 auth failed…).
const LOGIN_CODES = new Set(["DH-901", "DH-902", "DH-808", "DH-807", "DH-809"]);

async function call<T>(url: string, init: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await doFetch(url, {
			...init,
			headers: { Accept: "application/json", ...init.headers },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	} catch (error) {
		throw new DhanError(
			`Kosh couldn’t reach Dhan (${error instanceof Error ? error.message : "network error"}).`,
			0,
			null,
			false,
		);
	}
	const text = await response.text();
	let body: unknown = null;
	try {
		body = text ? JSON.parse(text) : null;
	} catch {
		body = null;
	}
	if (!response.ok || (isRecord(body) && body.status === "failure")) {
		const record = isRecord(body) ? body : {};
		const code = str(record.errorCode) ?? str(record.error_code);
		const message =
			str(record.errorMessage) ??
			str(record.message) ??
			str(record.remarks) ??
			`Dhan answered ${response.status}.`;
		throw new DhanError(
			message,
			response.status,
			code,
			response.status === 401 ||
				response.status === 403 ||
				(code !== null && LOGIN_CODES.has(code)),
		);
	}
	return body as T;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null =>
	typeof v === "string" && v.trim() ? v.trim() : null;

/** Dhan sometimes wraps a list as `{ data: [...] }`; take the list either way. */
function list<T>(body: unknown): T[] {
	if (Array.isArray(body)) return body as T[];
	if (isRecord(body) && Array.isArray(body.data)) return body.data as T[];
	return [];
}

// ─── Login ──────────────────────────────────────────────────────────────

export interface DhanApp {
	clientId: string;
	apiKey: string;
	apiSecret: string;
}

/** Step 1: a consent session for this app. Dhan allows 25 a day per client. */
export async function generateConsent(app: DhanApp): Promise<string> {
	const body = await call<Record<string, unknown>>(
		`${DHAN_AUTH}/app/generate-consent?client_id=${encodeURIComponent(app.clientId)}`,
		{
			method: "POST",
			headers: { app_id: app.apiKey, app_secret: app.apiSecret },
		},
	);
	const id = str(body?.consentAppId);
	if (!id)
		throw new DhanError(
			"Dhan didn’t start a login. Check the API key and secret.",
			200,
			null,
			true,
		);
	return id;
}

/** Step 2: where the browser goes to log in to Dhan. */
export const dhanLoginUrl = (consentId: string) =>
	`${DHAN_AUTH}/login/consentApp-login?consentAppId=${encodeURIComponent(consentId)}`;

export interface DhanToken {
	clientId: string;
	name: string | null;
	accessToken: string;
	/** Epoch ms. */
	expiresAt: number;
}

/** Dhan writes expiry as local India time without an offset ("2025-01-01T09:00:00.000"). */
export function parseDhanExpiry(value: unknown, now = Date.now()): number {
	const s = str(value);
	if (s) {
		const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(s);
		const at = Date.parse(hasZone ? s : `${s.replace(" ", "T")}+05:30`);
		if (Number.isFinite(at)) return at;
	}
	// Not stated: Dhan's tokens last a day.
	return now + 24 * 60 * 60 * 1000;
}

/** The `exp` (seconds) inside Dhan's JWT access token, in ms — null if it can't be read. */
export function jwtExpiry(accessToken: string): number | null {
	const part = accessToken.split(".")[1];
	if (!part) return null;
	try {
		const payload: unknown = JSON.parse(
			Buffer.from(part, "base64url").toString("utf8"),
		);
		const exp = isRecord(payload) ? payload.exp : null;
		return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
	} catch {
		return null;
	}
}

function token(body: Record<string, unknown> | null): DhanToken {
	const accessToken = str(body?.accessToken);
	const clientId = str(body?.dhanClientId);
	if (!accessToken || !clientId)
		throw new DhanError(
			"Dhan didn’t give Kosh a login. Try logging in again.",
			200,
			null,
			true,
		);
	// Dhan's tokens are JWTs whose `exp` is the truth; `expiryTime` is the fallback.
	const expiresAt = str(body?.expiryTime)
		? parseDhanExpiry(body?.expiryTime)
		: (jwtExpiry(accessToken) ?? parseDhanExpiry(null));
	return { clientId, name: str(body?.dhanClientName), accessToken, expiresAt };
}

/** Step 3: the tokenId from the redirect → the day's access token. */
export async function consumeConsent(
	app: DhanApp,
	tokenId: string,
): Promise<DhanToken> {
	return token(
		await call<Record<string, unknown>>(
			`${DHAN_AUTH}/app/consumeApp-consent?tokenId=${encodeURIComponent(tokenId)}`,
			{
				method: "POST",
				headers: { app_id: app.apiKey, app_secret: app.apiSecret },
			},
		),
	);
}

/**
 * Another 24 hours on a token that is still valid. Dhan documents this for
 * tokens made on Dhan Web; whether it extends API-key tokens too is not
 * stated, so callers treat a refusal as "log in again tomorrow", nothing worse.
 */
export async function renewToken(
	clientId: string,
	accessToken: string,
): Promise<DhanToken> {
	return token(
		await call<Record<string, unknown>>(`${DHAN_API}/RenewToken`, {
			method: "GET",
			headers: { "access-token": accessToken, dhanClientId: clientId },
		}),
	);
}

// ─── Reading ────────────────────────────────────────────────────────────

const dataHeaders = (clientId: string, accessToken: string) => ({
	"access-token": accessToken,
	"client-id": clientId,
});

/** "No holdings" comes back as an error from some Dhan endpoints; it is an empty list. */
const EMPTY = /no\s+(holdings?|records?|data|trades?)/i;

async function readList<T>(
	url: string,
	clientId: string,
	accessToken: string,
): Promise<T[]> {
	await pause(PAUSE_MS);
	try {
		return list<T>(
			await call<unknown>(url, {
				method: "GET",
				headers: dataHeaders(clientId, accessToken),
			}),
		);
	} catch (error) {
		if (error instanceof DhanError && !error.login && EMPTY.test(error.message))
			return [];
		throw error;
	}
}

export const getHoldings = (clientId: string, accessToken: string) =>
	readList<DhanHoldingJson>(`${DHAN_API}/holdings`, clientId, accessToken);

/** Every fill between two days (inclusive), all pages. */
export async function getTrades(
	clientId: string,
	accessToken: string,
	from: string,
	to: string,
): Promise<DhanTradeJson[]> {
	const out: DhanTradeJson[] = [];
	const seen = new Set<string>();
	// A guard, not a limit anyone should meet: 200 pages of fills in one window.
	for (let page = 0; page < 200; page++) {
		const rows = await readList<DhanTradeJson>(
			`${DHAN_API}/trades/${from}/${to}/${page}`,
			clientId,
			accessToken,
		);
		if (rows.length === 0) break;
		// If Dhan ever ignores the page number, the same page comes back: stop.
		const first = JSON.stringify(rows[0]);
		if (seen.has(first)) break;
		seen.add(first);
		out.push(...rows);
	}
	return out;
}

export const getLedger = (
	clientId: string,
	accessToken: string,
	from: string,
	to: string,
) =>
	readList<DhanLedgerJson>(
		`${DHAN_API}/ledger?from-date=${from}&to-date=${to}`,
		clientId,
		accessToken,
	);
