import { allowedOrigins } from "@backend/configs/allowed_origins.config";
import { MINIMUM_APP_BUILD } from "@backend/configs/compat.config";
import { isDev, isProd, isStaging } from "@backend/configs/env.config";
import { userAppRouter } from "@backend/routers/user_app/user_app.router";
import {
	TRACE_HEADERS_ALLOW,
	TRACE_HEADERS_EXPOSE,
} from "@backend/utils/cors.utils";
import { handleBoundaryError } from "@backend/utils/errorParser";
import { logger } from "@backend/utils/logger.utils";
import {
	APP_BUILD_HEADER,
	isBuildTooOld,
	UPDATE_REQUIRED,
} from "@connected-repo/zod-schemas/device/app_build";
import { trace } from "@opentelemetry/api";
import { LoggingHandlerPlugin } from "@orpc/experimental-pino";
import { ORPCError } from "@orpc/server";
import { BodyLimitPlugin, RPCHandler } from "@orpc/server/node";
import {
	CORSPlugin,
	RequestHeadersPlugin,
	ResponseHeadersPlugin,
	SimpleCsrfProtectionHandlerPlugin,
	StrictGetMethodPlugin,
} from "@orpc/server/plugins";
import type {
	NodeHttpRequest,
	NodeHttpResponse,
} from "@orpc/standard-server-node";

/**
 * A build the server refuses (426) is also told, by the browser's own header,
 * to forget the app's code: its service worker and Cache Storage, never the
 * cookies, so the sign-in stays. Its own Update could otherwise reload it into
 * the same old build for ever. Set before oRPC writes the response.
 */
export const markRefusedBuild = (
	headers: NodeHttpRequest["headers"],
	res: NodeHttpResponse,
): void => {
	const build = headers[APP_BUILD_HEADER];
	if (
		isBuildTooOld(Array.isArray(build) ? build[0] : build, MINIMUM_APP_BUILD)
	) {
		res.setHeader("Clear-Site-Data", '"cache", "storage"');
	}
};

export const reactAppHandler = new RPCHandler(userAppRouter, {
	plugins: [
		// The largest thing sent here is a statement, as text inside the request
		// (the contract allows about 12 MB of file). Anything bigger is refused
		// before it is read into memory or parsed.
		new BodyLimitPlugin({ maxBodySize: 20 * 1024 * 1024 }),
		new RequestHeadersPlugin(),
		new ResponseHeadersPlugin(),
		new CORSPlugin({
			origin: [...allowedOrigins],
			allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
			allowHeaders: [
				"content-type",
				"authorization",
				"x-csrf-token",
				APP_BUILD_HEADER,
				...TRACE_HEADERS_ALLOW,
			],
			exposeHeaders: [...TRACE_HEADERS_EXPOSE],
			credentials: true,
		}),
		new LoggingHandlerPlugin({
			logger,
			logRequestResponse: isDev,
			logRequestAbort: false,
		}),
		// CSRF protection — disabled in dev for easier testing. Bearer-token
		// callers (mobile, server-to-server) are excluded because the token
		// already proves origin.
		...(isProd || isStaging
			? [
					new SimpleCsrfProtectionHandlerPlugin({
						exclude: async ({ context }) => {
							const authHeader = context.reqHeaders
								?.get("authorization")
								?.trim();
							if (authHeader && /^bearer\s+/i.test(authHeader)) {
								return true;
							}
							return false;
						},
					}),
				]
			: []),
		new StrictGetMethodPlugin(),
	],
	interceptors: [
		async ({ request, next }) => {
			const span = trace.getActiveSpan();

			request.signal?.addEventListener("abort", () => {
				span?.addEvent("aborted", { reason: String(request.signal?.reason) });
			});

			// A build older than the server serves is told to update (426); the
			// app takes the new version (frontend lib/app-update). A request
			// naming no build (a script, an old app) is never refused.
			const build = request.headers[APP_BUILD_HEADER];
			if (
				isBuildTooOld(
					Array.isArray(build) ? build[0] : build,
					MINIMUM_APP_BUILD,
				)
			) {
				throw new ORPCError(UPDATE_REQUIRED, {
					status: 426,
					message:
						"This version of the app is out of date. Update to continue.",
				});
			}

			try {
				return await next();
			} catch (error) {
				// Enrich CSRF failures with source-identifying headers. The
				// default log line just says "Invalid CSRF token" with an
				// empty req.headers, which makes it impossible to tell whether
				// the caller is our SPA, a Traefik healthcheck, an uptime
				// monitor, or a scanner. Log once per rejection and only for
				// CSRF-related errors so we don't spam the log for auth/etc.
				const errCode = (error as { code?: string })?.code;
				const errMsg = (error as { message?: string })?.message ?? "";
				if (
					errCode === "CSRF_TOKEN_MISMATCH" ||
					errMsg.toLowerCase().includes("csrf")
				) {
					// Node HTTP headers: header names are already lowercased,
					// values can be string | string[] | undefined. Collapse
					// arrays for readable log lines.
					const h = (name: string): string | undefined => {
						const v = request.headers[name];
						return Array.isArray(v) ? v.join(", ") : v;
					};
					logger.warn(
						{
							url: request.url,
							method: request.method,
							userAgent: h("user-agent"),
							origin: h("origin"),
							referer: h("referer"),
							forwardedFor: h("x-forwarded-for"),
							realIp: h("x-real-ip"),
							host: h("host"),
						},
						"CSRF rejection — request source details",
					);
				}
				throw handleBoundaryError(error, "user_app");
			}
		},
	],
});
