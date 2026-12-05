import type { IncomingMessage, ServerResponse } from "node:http";
import { env } from "@backend/configs/env.config";
import {
	presentedToken,
	tokenMatches,
} from "@backend/modules/superadmin-mcp/lib/guard.superadmin_mcp";
import { superadminMcpServer } from "@backend/modules/superadmin-mcp/server.superadmin_mcp";
import { logger } from "@backend/utils/logger.utils";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

/**
 * `/superadmin` — the superadmin MCP, and nothing else, at exactly that path.
 *
 * Only the secret in `SUPERADMIN_MCP_TOKEN` opens it (`Authorization: Bearer …`
 * or `X-Kosh-Superadmin-Key`). No login, cookie or super-admin email does.
 * Unset: the path does not exist (404). Browsers are turned away (any request
 * carrying an Origin), so a page — even one on Kosh's own origin — can't use
 * it. Stateless: each POST is one complete MCP exchange.
 */

export const SUPERADMIN_PATH = "/superadmin";
const MAX_BODY_BYTES = 1_048_576;

export const isSuperadminPath = (url: string | undefined): boolean =>
	url === SUPERADMIN_PATH || url?.startsWith(`${SUPERADMIN_PATH}?`) === true;

const refuse = (
	res: ServerResponse,
	status: number,
	message: string,
	headers: Record<string, string> = {},
) => {
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Cache-Control": "no-store",
		...headers,
	});
	res.end(JSON.stringify({ error: message }));
};

async function readJson(req: IncomingMessage): Promise<unknown> {
	const chunks: Buffer[] = [];
	let total = 0;
	for await (const chunk of req) {
		const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
		total += buf.length;
		if (total > MAX_BODY_BYTES) throw new Error("Body too large");
		chunks.push(buf);
	}
	return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function handleSuperadminMcp(
	req: IncomingMessage,
	res: ServerResponse,
): Promise<void> {
	const secret = env.SUPERADMIN_MCP_TOKEN;
	if (!secret) return refuse(res, 404, "Not found");
	if (req.headers.origin) return refuse(res, 403, "Not from a browser");
	if (!tokenMatches(presentedToken(req.headers), secret)) {
		logger.warn(
			{
				ip: req.socket.remoteAddress,
				forwardedFor: req.headers["x-forwarded-for"],
			},
			"Superadmin MCP: wrong or missing secret",
		);
		return refuse(res, 401, "Unauthorized", { "WWW-Authenticate": "Bearer" });
	}
	if (req.method !== "POST")
		return refuse(res, 405, "POST only", { Allow: "POST" });

	let body: unknown;
	try {
		body = await readJson(req);
	} catch {
		return refuse(res, 400, "Send one JSON-RPC message or batch, under 1 MiB");
	}

	const server = superadminMcpServer();
	const transport = new StreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	res.on("close", () => {
		void transport.close();
		void server.close();
	});
	await server.connect(transport);
	await transport.handleRequest(req, res, body);
}
