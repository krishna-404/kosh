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
    // No IP address, cookies or bodies: the person is named by id alone
    // (setSentryUser). A family's holdings never travel with an event.
    // Sentry 11 collects all of these by default; only the browser and the
    // page it was on (User-Agent, Referer) are kept, as before.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent", "referer"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    },
    integrations: [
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
      // Page loads and navigations, named by route (it is browserTracingIntegration too).
      Sentry.reactRouterBrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
    ],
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
    // Sentry 11 streams every span on its own (page loads included); their
    // names and attributes carry the route, so they are collapsed here.
    beforeSendSpan: (span) => {
      span.name = normalizeUrlPath(span.name);
      for (const [key, value] of Object.entries(span.attributes)) {
        if (typeof value !== "string") continue;
        if (/^https?:\/\//.test(value)) span.attributes[key] = normalizeUrl(value);
        else if (value.startsWith("/")) span.attributes[key] = normalizeUrlPath(value);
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
 * Lazily set the Sentry user.
 */
export async function setSentryUser(user: { email?: string; username?: string; id?: string }) {
  const Sentry = await import("@sentry/react");
  return Sentry.setUser(user);
};
