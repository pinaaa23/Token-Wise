import { describe, expect, it } from "vitest";
import {
  computeCanonicalCacheKey,
  evaluateCacheEligibility,
} from "@/services/cache/cache-service";
import {
  AnthropicSseAccumulator,
  createCachedAnthropicSseStream,
} from "@/services/gateway/sse-stream";

describe("Anthropic SSE streaming & cache replay", () => {
  it("accumulates tokens, cache metrics, and text across chunked SSE frames", () => {
    const acc = new AnthropicSseAccumulator("claude-sonnet-4-20250514");

    acc.feed(
      'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_01","model":"claude-sonnet-4-20250514","usage":{"input_tokens":120,"cache_creation_input_tokens":50,"cache_read_input_tokens":400,"output_tokens":1}}}\n\n'
    );
    acc.feed(
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello "}}\n\n'
    );
    acc.feed(
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Claude Code!"}}\n\n'
    );
    acc.feed(
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":19}}\n\n'
    );

    const telemetry = acc.finalize();
    expect(telemetry.responseId).toBe("msg_01");
    expect(telemetry.inputTokens).toBe(120);
    expect(telemetry.outputTokens).toBe(19);
    expect(telemetry.cacheCreationInputTokens).toBe(50);
    expect(telemetry.cacheReadInputTokens).toBe(400);
    expect(telemetry.stopReason).toBe("end_turn");
    expect(telemetry.responseText).toBe("Hello Claude Code!");
  });

  it("replays a cached response as a valid Anthropic SSE stream", async () => {
    const stream = createCachedAnthropicSseStream({
      responseId: "msg_cache_1",
      model: "claude-sonnet-4-20250514",
      responseText: "Cached answer for Claude Code",
      inputTokens: 55,
      outputTokens: 7,
    });

    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const acc = new AnthropicSseAccumulator("fallback");

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      acc.feed(decoder.decode(value, { stream: true }));
    }

    const result = acc.finalize();
    expect(result.responseId).toBe("msg_cache_1");
    expect(result.responseText).toBe("Cached answer for Claude Code");
    expect(result.inputTokens).toBe(55);
    expect(result.outputTokens).toBe(7);
    expect(result.stopReason).toBe("end_turn");
  });

  it("bypasses TokenWise response cache when tools are present and hashes tool schemas", () => {
    const eligibility = evaluateCacheEligibility({
      settings: {
        cacheEnabled: true,
        maxCacheTemperature: 0.3,
        bypassRealtimeKeywords: true,
        customBypassPatterns: [],
      },
      temperature: 0.1,
      hasTools: true,
      messages: [{ role: "user", content: "Read src/app/page.tsx" }],
    });

    expect(eligibility).toEqual({ cacheable: false, reason: "tools_present" });

    const key1 = computeCanonicalCacheKey({
      providerId: "p1",
      model: "claude-sonnet-4-20250514",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 1024,
      temperature: 0.1,
      tools: [{ name: "Read", input_schema: { type: "object" } }],
    });

    const key2 = computeCanonicalCacheKey({
      providerId: "p1",
      model: "claude-sonnet-4-20250514",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 1024,
      temperature: 0.1,
      tools: [{ name: "Bash", input_schema: { type: "object" } }],
    });

    expect(key1).not.toBe(key2);
  });
});
