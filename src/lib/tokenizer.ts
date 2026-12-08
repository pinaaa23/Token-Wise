export interface TokenEstimateResult {
  tokens: number;
  source: "estimated_local";
}

export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

/**
 * Deterministic local token estimator for real-time previews when upstream
 * `count_tokens` has not been invoked. Always labeled as `estimated_local`.
 */
export function estimateTextTokens(text: string): number {
  const normalized = text ?? "";
  if (!normalized.trim()) return 0;

  // Approximate BPE tokenization: ~3.7 chars per token for mixed English/code,
  // slightly higher density for punctuation/symbols and non-ASCII characters.
  const nonAsciiCount = (normalized.match(/[^\x00-\x7F]/g) ?? []).length;
  const symbolCount = (normalized.match(/[{}[\]().,:;<>/?\\|=+*&^%$#@!~`-]/g) ?? []).length;
  const asciiWordChars = normalized.length - nonAsciiCount;

  const baseTokens = asciiWordChars / 3.8 + nonAsciiCount * 0.75 + symbolCount * 0.2;
  return Math.max(1, Math.ceil(baseTokens));
}

/** Estimate total input tokens across system prompt and message array, including framing overhead. */
export function estimateRequestTokens(
  messages: ChatMessageInput[],
  systemPrompt?: string | null
): TokenEstimateResult {
  let total = 0;

  if (systemPrompt && systemPrompt.trim()) {
    total += estimateTextTokens(systemPrompt) + 6;
  }

  for (const msg of messages) {
    total += estimateTextTokens(msg.content) + 4;
  }

  if (messages.length > 0) {
    total += 3;
  }

  return {
    tokens: total,
    source: "estimated_local",
  };
}
