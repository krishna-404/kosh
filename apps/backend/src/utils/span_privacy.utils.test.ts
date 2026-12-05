import { scrubAttributes } from "@backend/utils/scrub_span_exporter.utils";
import { traceSampler } from "@backend/utils/trace_sampler.utils";
import { ROOT_CONTEXT, SpanKind, TraceFlags, trace } from "@opentelemetry/api";
import { SamplingDecision } from "@opentelemetry/sdk-trace";
import { describe, expect, it } from "vitest";

// What a span may carry when it leaves for Sentry or another collector.
describe("span attributes leaving the process", () => {
	it("keep the SQL but never its bound values or who asked", () => {
		const kept = scrubAttributes({
			"db.query.text": "select * from users where email = $1",
			"db.postgresql.values": ["anil@example.com"],
			"db.query.parameter.0": "anil@example.com",
			"client.address": "203.0.113.9",
			"network.peer.address": "203.0.113.9",
			"url.query": "token=abc",
			"url.full": "https://api.example.com/x?api_key=secret",
			"http.route": "/api/user-app/accounts/:id",
		});
		expect(kept).toEqual({
			"db.query.text": "select * from users where email = $1",
			"url.full": "https://api.example.com/x",
			"http.route": "/api/user-app/accounts/:id",
		});
	});
});

describe("which requests are traced", () => {
	const sample = (path: string, rate: number, parentSampled?: boolean) => {
		const context =
			parentSampled === undefined
				? ROOT_CONTEXT
				: trace.setSpanContext(ROOT_CONTEXT, {
						traceId: "0af7651916cd43dd8448eb211c80319c",
						spanId: "b7ad6b7169203331",
						traceFlags: parentSampled ? TraceFlags.SAMPLED : TraceFlags.NONE,
						isRemote: true,
					});
		return traceSampler(rate).shouldSample(
			context,
			"0af7651916cd43dd8448eb211c80319c",
			"GET",
			SpanKind.SERVER,
			{ "url.path": path },
			[],
		).decision;
	};

	it("never traces health checks or the Sentry tunnel, even under a sampled parent", () => {
		expect(sample("/health", 1)).toBe(SamplingDecision.NOT_RECORD);
		expect(sample("/api/sentry-tunnel", 1, true)).toBe(
			SamplingDecision.NOT_RECORD,
		);
	});

	it("follows the browser's decision, else samples at the rate", () => {
		expect(sample("/api/user-app/x", 0, true)).toBe(
			SamplingDecision.RECORD_AND_SAMPLED,
		);
		expect(sample("/api/user-app/x", 1, false)).toBe(
			SamplingDecision.NOT_RECORD,
		);
		expect(sample("/api/user-app/x", 1)).toBe(
			SamplingDecision.RECORD_AND_SAMPLED,
		);
	});
});
