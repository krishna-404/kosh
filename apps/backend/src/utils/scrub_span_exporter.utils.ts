import { normalizeUrlPath } from "@backend/utils/sentry_url_template";
import type { Attributes } from "@opentelemetry/api";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace";

/**
 * Attributes that never leave the process. Bound SQL values carry password
 * hashes, tokens, OTPs and emails; client addresses name a person. Sentry 11
 * receives our spans over OTLP, past `beforeSendSpan`, so this is the only
 * place they can be dropped — and it covers every exporter alike.
 */
const DROPPED_KEYS = new Set([
	"db.postgresql.values",
	"db.statement.parameters",
	"db.sql.parameters",
	"values",
	"client.address",
	"network.peer.address",
	"http.client_ip",
	"url.query",
]);
const DROPPED_PREFIXES = ["db.query.parameter."];

/** URL-valued attributes kept without their query string (a verify link's token, an API key). */
const URL_KEYS = ["url.full", "http.url", "http.target"];

export function scrubAttributes(attributes: Attributes): Attributes {
	const kept: Attributes = {};
	for (const [key, value] of Object.entries(attributes)) {
		if (DROPPED_KEYS.has(key)) continue;
		if (DROPPED_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
		kept[key] =
			URL_KEYS.includes(key) && typeof value === "string"
				? value.split("?")[0]
				: value;
	}
	return kept;
}

function scrubSpan(span: ReadableSpan): ReadableSpan {
	return {
		// Handler spans are named by the raw path ("POST /api/…/01H…"): ids collapse to `:id`.
		name: normalizeUrlPath(span.name),
		kind: span.kind,
		spanContext: () => span.spanContext(),
		parentSpanContext: span.parentSpanContext,
		startTime: span.startTime,
		endTime: span.endTime,
		status: span.status,
		attributes: scrubAttributes(span.attributes),
		links: span.links,
		events: span.events,
		duration: span.duration,
		ended: span.ended,
		resource: span.resource,
		instrumentationScope: span.instrumentationScope,
		droppedAttributesCount: span.droppedAttributesCount,
		droppedEventsCount: span.droppedEventsCount,
		droppedLinksCount: span.droppedLinksCount,
	};
}

/** Wraps an exporter so every span it sends has gone through `scrubAttributes` and has ids out of its name. */
export function scrubbingExporter(inner: SpanExporter): SpanExporter {
	return {
		export: (spans, resultCallback) =>
			inner.export(spans.map(scrubSpan), resultCallback),
		shutdown: () => inner.shutdown(),
		forceFlush: () => inner.forceFlush?.() ?? Promise.resolve(),
	};
}
