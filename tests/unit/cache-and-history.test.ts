import { describe, expect, it } from "vitest";
import {
  computeCanonicalCacheKey,
  evaluateCacheEligibility,
} from "@/services/cache/cache-service";

const DEFAULT_SETTINGS = {
  cacheEnabled: true,
  maxCacheTemperature: 0.3,
  bypassRealtimeKeywords: true,
  customBypassPatterns: ["live database", "harga emas"],
};

describe("canonical cache key generation", () => {
  it("produces identical keys for equivalent normalized requests", () => {
    const keyA = computeCanonicalCacheKey({
      providerId: "prov-1",
      model: "claude-sonnet-4-20250514",
      systemPrompt: "  You are concise.  ",
      messages: [{ role: "user", content: "Explain HTTP 429\r\n" }],
      maxTokens: 1024,
      temperature: 0.2,
    });

    const keyB = computeCanonicalCacheKey({
      providerId: "prov-1",
      model: "claude-sonnet-4-20250514",
      systemPrompt: "You are concise.",
      messages: [{ role: "user", content: "Explain HTTP 429" }],
      maxTokens: 1024,
      temperature: 0.2,
    });

    expect(keyA).toBe(keyB);
    expect(keyA).toHaveLength(64);
  });

  it("changes key when model, temperature, contextHash, or message differs", () => {
    const base = {
      providerId: "prov-1",
      model: "claude-sonnet-4-20250514",
      systemPrompt: "System",
      messages: [{ role: "user" as const, content: "Hello" }],
      maxTokens: 1024,
      temperature: 0.2,
    };

    const baseKey = computeCanonicalCacheKey(base);
    const diffModel = computeCanonicalCacheKey({
      ...base,
      model: "claude-3-5-haiku-20241022",
    });
    const diffTemp = computeCanonicalCacheKey({ ...base, temperature: 0.25 });
    const diffContext = computeCanonicalCacheKey({
      ...base,
      contextHash: "ctx-abc",
    });

    expect(diffModel).not.toBe(baseKey);
    expect(diffTemp).not.toBe(baseKey);
    expect(diffContext).not.toBe(baseKey);
  });
});

describe("cache eligibility & real-time bypass guard", () => {
  it("allows deterministic low-temperature prompts", () => {
    const res = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.2,
      messages: [{ role: "user", content: "Explain SOLID principles in TypeScript." }],
    });
    expect(res).toEqual({ cacheable: true, reason: null });
  });

  it("bypasses cache when cache is disabled or forceFresh is true", () => {
    const disabled = evaluateCacheEligibility({
      settings: { ...DEFAULT_SETTINGS, cacheEnabled: false },
      temperature: 0.1,
      messages: [{ role: "user", content: "Hello" }],
    });
    expect(disabled).toEqual({ cacheable: false, reason: "cache_disabled" });

    const forced = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.1,
      forceFresh: true,
      messages: [{ role: "user", content: "Hello" }],
    });
    expect(forced).toEqual({ cacheable: false, reason: "force_fresh" });
  });

  it("bypasses cache when temperature exceeds maxCacheTemperature", () => {
    const res = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.7,
      messages: [{ role: "user", content: "Write a creative poem." }],
    });
    expect(res).toEqual({ cacheable: false, reason: "high_temperature" });
  });

  it("bypasses cache for real-time keywords (English & Indonesian) and custom patterns", () => {
    const indonesian = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.1,
      messages: [{ role: "user", content: "Berapa kurs hari ini untuk USD?" }],
    });
    expect(indonesian.cacheable).toBe(false);
    expect(indonesian.reason).toContain("realtime_keyword");

    const custom = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.1,
      messages: [{ role: "user", content: "Cek harga emas terbaru." }],
    });
    expect(custom.cacheable).toBe(false);
    expect(custom.reason).toContain("realtime_keyword");

    const customOnly = evaluateCacheEligibility({
      settings: DEFAULT_SETTINGS,
      temperature: 0.1,
      messages: [{ role: "user", content: "Query live database status." }],
    });
    expect(customOnly).toEqual({
      cacheable: false,
      reason: "custom_pattern:live database",
    });
  });
});
