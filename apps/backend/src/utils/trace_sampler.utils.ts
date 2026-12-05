import type { Attributes, Context, Link, SpanKind } from "@opentelemetry/api";
import {
	ParentBasedSampler,
	type Sampler,
	SamplingDecision,
	type SamplingResult,
	TraceIdRatioBasedSampler,
} from "@opentelemetry/sdk-trace";

/**
 * Requests never traced (ported from MyPropInfo): health checks, the Sentry
 * tunnel and the root. They would spend the trace allowance on nothing.
 */
const UNTRACED_PATHS = [
	/^\/health\b/,
	/^\/api\/health\b/,
	/^\/api\/sentry-tunnel\b/,
	/^\/?$/,
];

function isUntraced(attributes: Attributes): boolean {
	const path = attributes["url.path"] ?? attributes["http.target"];
	return (
		typeof path === "string" &&
		UNTRACED_PATHS.some((pattern) => pattern.test(path))
	);
}

/**
 * The untraced paths are dropped first, even under a sampled parent; then a
 * caller's decision (the browser's `traceparent`) is kept, and a new trace is
 * sampled at `rate`.
 */
export function traceSampler(rate: number): Sampler {
	const parentBased = new ParentBasedSampler({
		root: new TraceIdRatioBasedSampler(rate),
	});
	return {
		shouldSample(
			context: Context,
			traceId: string,
			spanName: string,
			spanKind: SpanKind,
			attributes: Attributes,
			links: Link[],
		): SamplingResult {
			if (isUntraced(attributes))
				return { decision: SamplingDecision.NOT_RECORD };
			return parentBased.shouldSample(
				context,
				traceId,
				spanName,
				spanKind,
				attributes,
				links,
			);
		},
		toString: () => `KoshSampler{${parentBased.toString()}}`,
	};
}
