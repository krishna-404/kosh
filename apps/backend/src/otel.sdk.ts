// Initialize OpenTelemetry + Sentry before the HTTP server (or any instrumented module) loads.
//
// OpenTelemetry owns tracing: our NodeSDK samples, and exports spans over OTLP
// to Sentry (and to OTEL_TRACE_EXPORTER_URL when set). Sentry 11 handles errors
// and logs only, and `openTelemetryIntegration` ties them to the active span.
// `tracesSampleRate` stays unset, or Sentry would add HTTP spans of its own.
import { IncomingMessage } from "node:http";
import { env, isDev, isProd } from "@backend/configs/env.config";
import { buildRelease } from "@backend/utils/build_release.utils";
import { scrubbingExporter } from "@backend/utils/scrub_span_exporter.utils";
import {
	normalizeUrl,
	normalizeUrlPath,
} from "@backend/utils/sentry_url_template";
import { traceSampler } from "@backend/utils/trace_sampler.utils";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace";
import { ORPCInstrumentation } from "@orpc/otel";
import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

/** The request's path with ids collapsed, as server spans are named by. */
const routeOf = (request: { url?: string }): string =>
	normalizeUrlPath(new URL(request.url ?? "/", "http://kosh").pathname);

const release = buildRelease(env.OTEL_SERVICE_NAME);
const environment = env.SENTRY_ENVIRONMENT || env.NODE_ENV;
const profileSessionSampleRate = env.SENTRY_PROFILES_SAMPLE_RATE ?? 0;

Sentry.init({
	dsn: env.SENTRY_DSN,
	// `enabled: false` makes every Sentry.* call a no-op, so the SDK is safe to
	// keep wired up everywhere even when no DSN is configured (CI, local dev).
	enabled: Boolean(env.SENTRY_DSN),
	environment,
	// Always the commit the image was built from; not configurable (see build_release.utils).
	release,
	sampleRate: 1.0,
	integrations: [
		Sentry.openTelemetryIntegration(),
		nodeProfilingIntegration(),
		// Our own HttpInstrumentation creates spans and propagates traces.
		Sentry.httpIntegration({ spans: false, tracePropagation: false }),
		// Pino → Sentry as breadcrumbs (not events) is wired in utils/logger.utils.ts.
		// Sentry's pinoIntegration sends logs as events, which floods the issue list.
	],
	// No PII. Sentry 11 collects cookies, headers, bodies, query data and user
	// details by default; Kosh sends none of it. An error names the person by
	// id alone and never carries a request body (a password, a statement).
	dataCollection: {
		userInfo: false,
		cookies: false,
		httpHeaders: {
			request: {
				allow: ["user-agent", "content-type", "content-length", "x-app-build"],
			},
			response: false,
		},
		httpBodies: [],
		urlQueryParams: false,
		databaseQueryData: false,
		queues: false,
		stackFrameVariables: false,
		graphQL: { document: false, variables: false },
		genAI: { inputs: false, outputs: false },
		mcp: { inputs: false, outputs: false },
	},
	// Profiles follow Sentry's own spans in `trace` mode, and there are none
	// here; a sampled process is profiled throughout instead (started below).
	profileSessionSampleRate,
	profileLifecycle: "manual",
	// Collapse ULID/UUID/6+digit path segments to `:id` so events group by
	// URL shape rather than by unique row id.
	beforeSend: (event) => {
		if (event.transaction) {
			event.transaction = normalizeUrlPath(event.transaction);
		}
		if (event.request?.url) {
			event.request.url = normalizeUrl(event.request.url);
		}
		return event;
	},
});
if (profileSessionSampleRate > 0) Sentry.profiler.startProfiler();

const sentryOtlp = env.SENTRY_DSN
	? Sentry.getOtlpTracesEndpoint(env.SENTRY_DSN)
	: undefined;
const exporters = [
	...(sentryOtlp ? [new OTLPTraceExporter(sentryOtlp)] : []),
	...(env.OTEL_TRACE_EXPORTER_URL
		? [new OTLPTraceExporter({ url: env.OTEL_TRACE_EXPORTER_URL })]
		: []),
];

export const otelNodeSdk = new NodeSDK({
	resource: resourceFromAttributes({
		"service.name": env.OTEL_SERVICE_NAME,
		// Sentry's OTLP intake reads the environment from here…
		"deployment.environment": environment,
	}),
	sampler: traceSampler(env.SENTRY_TRACES_SAMPLE_RATE ?? (isProd ? 0.1 : 1.0)),
	// The default W3C `traceparent` + `baggage` propagator: the browser sends
	// `traceparent` beside `sentry-trace` (propagateTraceparent), so its trace
	// continues here.
	spanProcessors: [
		// …but the release only from a span attribute (not service.version, not
		// the resource), so every span is stamped with it as it starts.
		{
			onStart: (span) => span.setAttribute("sentry.release", release),
			onEnd: () => {},
			forceFlush: () => Promise.resolve(),
			shutdown: () => Promise.resolve(),
		},
		...exporters.map(
			(exporter) =>
				new BatchSpanProcessor({ exporter: scrubbingExporter(exporter) }),
		),
	],
	instrumentations: [
		new ORPCInstrumentation(),
		// No `enhancedDatabaseReporting`: it would attach every bound value.
		new PgInstrumentation({ requireParentSpan: true }),
		new HttpInstrumentation({
			// instrumentation-http writes only `url.path` on server spans and names
			// them "POST"/"GET"; Sentry groups transactions by that name. The
			// route (ids collapsed to `:id`) goes in both.
			startIncomingSpanHook: (request) => ({ "http.route": routeOf(request) }),
			applyCustomAttributesOnSpan: (span, request) => {
				if (!(request instanceof IncomingMessage)) return; // outgoing calls keep theirs
				span.updateName(`${request.method ?? "GET"} ${routeOf(request)}`);
			},
		}),
	],
});

otelNodeSdk.start();

if (isDev) {
	console.info("Backend Sentry initialized:", Sentry.isInitialized());
}
