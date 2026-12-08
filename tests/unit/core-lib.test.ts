import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  maskApiKey,
  sha256Hex,
} from "@/lib/crypto";
import { calculateCostUsd, resolveModelPricing } from "@/lib/pricing";
import { estimateRequestTokens, estimateTextTokens } from "@/lib/tokenizer";

const TEST_MASTER_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("crypto utilities", () => {
  it("encrypts and decrypts an API key using AES-256-GCM", () => {
    const original = "sk-ant-api03-super-secret-key-9876543210";
    const encrypted = encryptSecret(original, TEST_MASTER_KEY);

    expect(encrypted.encryptedApiKey).not.toContain(original);
    expect(encrypted.keyPreview).toBe("sk-ant-...3210");
    expect(encrypted.keyIv).toHaveLength(24);
    expect(encrypted.keyAuthTag).toHaveLength(32);

    const decrypted = decryptSecret(encrypted, TEST_MASTER_KEY);
    expect(decrypted).toBe(original);
  });

  it("rejects decryption with a different master key", () => {
    const encrypted = encryptSecret("sk-ant-secret-12345678", TEST_MASTER_KEY);
    const wrongKey =
      "abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd";

    expect(() => decryptSecret(encrypted, wrongKey)).toThrow();
  });

  it("masks short and standard API keys cleanly", () => {
    expect(maskApiKey("short")).toBe("••••••••");
    expect(maskApiKey("sk-ant-1234567890")).toBe("sk-ant-...7890");
  });

  it("computes deterministic SHA-256 hex digests", () => {
    const a = sha256Hex("hello tokenwise");
    const b = sha256Hex("hello tokenwise");
    const c = sha256Hex("hello tokenwise!");

    expect(a).toBe(b);
    expect(a).toHaveLength(64);
    expect(a).not.toBe(c);
  });
});

describe("pricing utilities", () => {
  it("resolves known Anthropic models and calculates exact USD cost", () => {
    const sonnet = resolveModelPricing("claude-sonnet-4-20250514");
    expect(sonnet.inputCostPerMtok).toBe(3);
    expect(sonnet.outputCostPerMtok).toBe(15);

    // 100k input ($0.30) + 10k output ($0.15) = $0.45
    const cost = calculateCostUsd(100_000, 10_000, sonnet);
    expect(cost).toBe(0.45);
  });

  it("never produces negative costs", () => {
    const haiku = resolveModelPricing("claude-3-5-haiku-20241022");
    expect(calculateCostUsd(-50, 0, haiku)).toBe(0);
  });
});

describe("tokenizer utilities", () => {
  it("returns 0 tokens for empty text and positive counts for prompts", () => {
    expect(estimateTextTokens("   ")).toBe(0);
    expect(estimateTextTokens("Summarize this architecture cleanly.")).toBeGreaterThan(3);
  });

  it("estimates request tokens across system prompt and messages", () => {
    const result = estimateRequestTokens(
      [{ role: "user", content: "Explain caching in 3 bullets." }],
      "You are a concise backend engineer."
    );
    expect(result.source).toBe("estimated_local");
    expect(result.tokens).toBeGreaterThan(10);
  });
});
