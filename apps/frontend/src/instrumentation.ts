import { env, isDev } from "@frontend/configs/env.config";
import { fallbackToTunnel } from "@frontend/utils/sentry_transport";
import {
  normalizeUrl,
  normalizeUrlPath,
} from "@frontend/utils/sentry_url_template";
import { useEffect } from "react";
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from "react-router";
import pkg from "../package.json";

/** Same origin, so blockers that drop *.ingest.sentry.io let it through. */
const SENTRY_TUNNEL = "/api/sentry-tunnel";

/**
 * Where the allowance goes (ported from MyPropInfo): every error, a replay
 * only with an error, a share of page loads, warnings and errors as logs.
 */
const TRACES_SAMPLE_RATE = 0.3;

/** Errors that are the network or the browser, not the app: they would only spend the error allowance. */
const IGNORED_ERRORS = [
  "ResizeObserver loop limit exceeded",
  "ResizeObserver loop completed with undelivered notifications",
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource",
  "The user aborted a request",
  "AbortError",
  "Non-Error promise rejection captured",
];

/**
 * Lazily initializes Sentry instrumentation.
 * This keeps the SDK out of the initial bundle.
 */
export async function initInstrumentation() {
  const Sentry = await import("@sentry/react");

  const transport = fallbackToTunnel(Sentry.makeFetchTransport, {
    tunnelUrl: SENTRY_TUNNEL,
    dsn: env.VITE_SENTRY_DSN,
    isEnabled: !isDev,
  });

  Sentry.init({
    dsn: env.VITE_SENTRY_DSN,
    release: `${env.VITE_OTEL_SERVICE_NAME}@${env.VITE_SENTRY_RELEASE || pkg.version}`,
    environment: env.VITE_SENTRY_ENV || env.VITE_USER_NODE_ENV,
    // No IP address and no request headers: the person is named by id alone
    // (setSentryUser). A family's holdings never travel with an event.
    sendDefaultPii: false,
    integrations: [
      // If you're using react router, use the integration for your react router version instead.
      // Learn more at
      // https://docs.sentry.io/platforms/javascript/guides/react/configuration/integrations/react-router/
      Sentry.browserTracingIntegration(),
      // Warnings and errors from the console go to Logs, not to Issues; a
      // plain console.log is development noise.
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
      // Sentry.feedbackIntegration({
      //   // Additional SDK configuration goes in here, for example:
      //   colorScheme: "system",
      // }),
      // Replays carry what was on screen, and Kosh's screens are a family's
      // money: every word, input and image is masked, so a replay shows where
      // people tapped and what broke, never an amount or a name. Network
      // bodies and headers are not recorded.
      Sentry.replayIntegration({
        maskAllText: true,
        maskAllInputs: true,
        blockAllMedia: true,
        stickySession: true,
      }),
      Sentry.reactRouterV7BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
    ],
    // Enable logs to be sent to Sentry
    enableLogs: true,
    // Also emit W3C `traceparent` on outbound fetches so the backend (and any
    // downstream) stitches under the vendor-neutral standard, not just Sentry's
    // own `sentry-trace` header.
    propagateTraceparent: true,
    tracesSampleRate: isDev ? 0 : TRACES_SAMPLE_RATE,
    // Set `tracePropagationTargets` to control for which URLs trace propagation should be enabled
    // Empty VITE_API_URL = same-origin deploy; the /api/ path prefix is the
    // only reliable marker to propagate traces on since we can't compare hosts.
    tracePropagationTargets: [
      "localhost",
      ...(env.VITE_API_URL ? [env.VITE_API_URL] : [/^\/api\//]),
    ],
    // Direct first, the same-origin tunnel only once direct is blocked
    // (utils/sentry_transport); no probe before start. nginx forwards the
    // tunnel to the one ingest URL derived from SENTRY_DSN.
    transport,
    // No replays at random; every one with an error.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: isDev ? 0 : 1.0,
    ignoreErrors: IGNORED_ERRORS,
    // Extensions and injected scripts are not ours.
    denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-web-extension:\/\//],
    // Collapse ULID/UUID/6+digit path segments to `:id` so events group
    // by URL shape rather than by unique row id — see utils/sentry_url_template.
    beforeSend: (event) => {
      if (event.transaction) {
        event.transaction = normalizeUrlPath(event.transaction);
      }
      if (event.request?.url) {
        event.request.url = normalizeUrl(event.request.url);
      }
      return event;
    },
    beforeSendTransaction: (event) => {
      if (event.transaction) {
        event.transaction = normalizeUrlPath(event.transaction);
      }
      if (event.request?.url) {
        event.request.url = normalizeUrl(event.request.url);
      }
      return event;
    },
    // Interaction and web-vital spans are sent on their own, past
    // beforeSendTransaction: their names and attributes carry the route too.
    beforeSendSpan: (span) => {
      if (span.description) span.description = normalizeUrlPath(span.description);
      if (span.data) {
        for (const [key, value] of Object.entries(span.data)) {
          if (typeof value !== "string") continue;
          if (/^https?:\/\//.test(value)) span.data[key] = normalizeUrl(value);
          else if (value.startsWith("/")) span.data[key] = normalizeUrlPath(value);
        }
      }
      return span;
    },
    beforeBreadcrumb: (breadcrumb) => {
      const data = breadcrumb.data;
      if (data && typeof data.url === "string") data.url = normalizeUrl(data.url);
      if (data && typeof data.to === "string") data.to = normalizeUrlPath(data.to);
      if (data && typeof data.from === "string") data.from = normalizeUrlPath(data.from);
      return breadcrumb;
    },
  });
};

/**
 * Reports a failure the app caught and showed on screen itself, which Sentry
 * would otherwise never see. Tags name where it failed; nothing a person typed.
 */
export async function captureHandledError(error: unknown, tags: Record<string, string | number>) {
  if (!env.VITE_SENTRY_DSN) return;
  const Sentry = await import("@sentry/react");
  Sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(tags)) scope.setTag(key, String(value));
    Sentry.captureException(error instanceof Error ? error : new Error(String(error)));
  });
}

/**
 * Lazily capture a message in Sentry.
 */
export async function captureSentryMessage(
  message: string,
  options?: Parameters<typeof import("@sentry/react").captureMessage>[1],
) {
  const Sentry = await import("@sentry/react");
  return Sentry.captureMessage(message, options);
}

/**
 * Lazily set the Sentry user.
 */
export async function setSentryUser(user: { email?: string; username?: string; id?: string }) {
  const Sentry = await import("@sentry/react");
  return Sentry.setUser(user);
};
