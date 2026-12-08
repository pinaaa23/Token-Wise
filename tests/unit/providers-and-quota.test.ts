import { describe, expect, it } from "vitest";
import type { ApiProvider } from "@prisma/client";
import {
  buildAnthropicEndpoint,
  sendAnthropicMessage,
  testAnthropicConnection,
} from "@/services/providers/anthropic-client";
import { toSafeProviderView } from "@/services/providers/provider-service";
import { computeRollingQuotaStatus } from "@/services/providers/quota-service";

describe("rolling window request quota", () => {
  it("tracks 500 requests per 5-hour rolling window and ignores expired slots", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const fiveHoursSec = 5 * 3600;

    const expired = new Date(now.getTime() - (fiveHoursSec + 10) * 1000);
    const oldestActive = new Date(now.getTime() - 4 * 3600 * 1000);
    const recent = new Date(now.getTime() - 60 * 1000);

    const status = computeRollingQuotaStatus({
      upstreamTimestampsInWindow: [expired, oldestActive, recent],
      windowRequestLimit: 500,
      windowDurationSeconds: fiveHoursSec,
      now,
    });

    expect(status.configured).toBe(true);
    expect(status.requestsUsed).toBe(2);
    expect(status.requestsRemaining).toBe(498);
    expect(status.isExhausted).toBe(false);
    expect(status.nextSlotRecoveryAt).toBe(
      new Date(oldestActive.getTime() + fiveHoursSec * 1000).toISOString()
    );
  });

  it("marks quota as exhausted when active window hits limit", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const timestamps = Array.from({ length: 500 }, (_, idx) =>
      new Date(now.getTime() - (500 - idx) * 1000)
    );

    const status = computeRollingQuotaStatus({
      upstreamTimestampsInWindow: timestamps,
      windowRequestLimit: 500,
      windowDurationSeconds: 18000,
      now,
    });

    expect(status.requestsUsed).toBe(500);
    expect(status.requestsRemaining).toBe(0);
    expect(status.utilizationPercent).toBe(100);
    expect(status.isExhausted).toBe(true);
  });
});

describe("Anthropic-compatible client adapter", () => {
  it("normalizes base URLs with or without trailing /v1", () => {
    expect(buildAnthropicEndpoint("https://api.anthropic.com", "/v1/messages")).toBe(
      "https://api.anthropic.com/v1/messages"
    );
    expect(buildAnthropicEndpoint("https://proxy.local/v1/", "/v1/messages")).toBe(
      "https://proxy.local/v1/messages"
    );
  });

  it("parses successful message usage and rate-limit headers", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          id: "msg_123",
          model: "claude-sonnet-4-20250514",
          stop_reason: "end_turn",
          content: [{ type: "text", text: "Hello from TokenWise test." }],
          usage: { input_tokens: 42, output_tokens: 18 },
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "anthropic-ratelimit-requests-remaining": "49",
          },
        }
      );

    const result = await sendAnthropicMessage({
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-ant-test",
      apiVersion: "2023-06-01",
      payload: {
        model: "claude-sonnet-4-20250514",
        max_tokens: 100,
        messages: [{ role: "user", content: "Hi" }],
      },
      fetchImpl: mockFetch,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.responseText).toBe("Hello from TokenWise test.");
      expect(result.inputTokens).toBe(42);
      expect(result.outputTokens).toBe(18);
      expect(result.rateLimits.requestsRemaining).toBe("49");
    }
  });

  it("handles upstream 429 rate-limit responses cleanly", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: { type: "rate_limit_error", message: "Too many requests" },
        }),
        {
          status: 429,
          headers: { "retry-after": "30" },
        }
      );

    const result = await sendAnthropicMessage({
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-ant-test",
      apiVersion: "2023-06-01",
      payload: {
        model: "claude-sonnet-4-20250514",
        max_tokens: 100,
        messages: [{ role: "user", content: "Hi" }],
      },
      fetchImpl: mockFetch,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.isRateLimited).toBe(true);
      expect(result.rateLimits.retryAfterSeconds).toBe(30);
    }
  });

  it("falls back to minimal message ping if /v1/models returns 404", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/v1/models")) {
        return new Response("Not found", { status: 404 });
      }
      return new Response(
        JSON.stringify({
          id: "msg_ping",
          model: "claude-3-5-haiku-20241022",
          content: [{ type: "text", text: "pong" }],
          usage: { input_tokens: 5, output_tokens: 1 },
        }),
        { status: 200 }
      );
    };

    const res = await testAnthropicConnection({
      baseUrl: "https://custom-proxy.example.com",
      apiKey: "sk-custom-key",
      apiVersion: "2023-06-01",
      defaultModel: "claude-3-5-haiku-20241022",
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(res.methodUsed).toBe("minimal_message");
  });
});

describe("provider view sanitization", () => {
  it("never leaks encrypted API key material in SafeProviderView", () => {
    const record: ApiProvider = {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Claude Main",
      providerType: "anthropic",
      baseUrl: "https://api.anthropic.com",
      encryptedApiKey: "SECRET_CIPHERTEXT",
      keyIv: "SECRET_IV",
      keyAuthTag: "SECRET_TAG",
      keyPreview: "sk-ant-...1234",
      defaultModel: "claude-sonnet-4-20250514",
      apiVersion: "2023-06-01",
      rpmLimit: null,
      tpmLimit: null,
      windowRequestLimit: 500,
      windowDurationSeconds: 18000,
      status: "connected",
      lastTestedAt: null,
      lastError: null,
      isActive: true,
      createdAt: new Date("2026-12-08T10:00:00Z"),
      updatedAt: new Date("2026-12-08T10:00:00Z"),
    };

    const safeView = toSafeProviderView(record);
    const serialized = JSON.stringify(safeView);

    expect(serialized).not.toContain("SECRET_CIPHERTEXT");
    expect(serialized).not.toContain("SECRET_IV");
    expect(serialized).not.toContain("SECRET_TAG");
    expect(safeView.keyPreview).toBe("sk-ant-...1234");
    expect(safeView.windowRequestLimit).toBe(500);
  });
});
