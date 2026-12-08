export interface ModelPricing {
  modelId: string;
  displayName: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputCostPerMtok: number;
  outputCostPerMtok: number;
  supportsCountTokens: boolean;
}

export const DEFAULT_MODEL_PRICING: Record<string, ModelPricing> = {
  "claude-opus-4-1-20250805": {
    modelId: "claude-opus-4-1-20250805",
    displayName: "Claude Opus 4.1",
    contextWindow: 200000,
    maxOutputTokens: 32000,
    inputCostPerMtok: 15,
    outputCostPerMtok: 75,
    supportsCountTokens: true,
  },
  "claude-sonnet-4-20250514": {
    modelId: "claude-sonnet-4-20250514",
    displayName: "Claude Sonnet 4",
    contextWindow: 200000,
    maxOutputTokens: 64000,
    inputCostPerMtok: 3,
    outputCostPerMtok: 15,
    supportsCountTokens: true,
  },
  "claude-3-7-sonnet-20250219": {
    modelId: "claude-3-7-sonnet-20250219",
    displayName: "Claude 3.7 Sonnet",
    contextWindow: 200000,
    maxOutputTokens: 64000,
    inputCostPerMtok: 3,
    outputCostPerMtok: 15,
    supportsCountTokens: true,
  },
  "claude-3-5-haiku-20241022": {
    modelId: "claude-3-5-haiku-20241022",
    displayName: "Claude 3.5 Haiku",
    contextWindow: 200000,
    maxOutputTokens: 8192,
    inputCostPerMtok: 0.8,
    outputCostPerMtok: 4,
    supportsCountTokens: true,
  },
};

const FALLBACK_PRICING: ModelPricing = {
  modelId: "custom-anthropic-compatible",
  displayName: "Custom Compatible Model",
  contextWindow: 200000,
  maxOutputTokens: 8192,
  inputCostPerMtok: 3,
  outputCostPerMtok: 15,
  supportsCountTokens: false,
};

/** Resolve pricing metadata for a model ID with safe fallback matching. */
export function resolveModelPricing(
  modelId: string,
  override?: Partial<ModelPricing> | null
): ModelPricing {
  const exact = DEFAULT_MODEL_PRICING[modelId];
  const prefixMatch =
    exact ??
    Object.values(DEFAULT_MODEL_PRICING).find((entry) =>
      modelId.toLowerCase().includes(entry.modelId.split("-").slice(0, 3).join("-"))
    );

  const base = prefixMatch ?? { ...FALLBACK_PRICING, modelId, displayName: modelId };
  if (!override) return base;

  return {
    ...base,
    ...override,
  };
}

/** Calculate USD cost from exact or estimated token counts rounded to 6 decimals. */
export function calculateCostUsd(
  inputTokens: number,
  outputTokens: number,
  pricing: Pick<ModelPricing, "inputCostPerMtok" | "outputCostPerMtok">
): number {
  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens);
  const inputCost = (safeInput / 1_000_000) * pricing.inputCostPerMtok;
  const outputCost = (safeOutput / 1_000_000) * pricing.outputCostPerMtok;
  return Number((inputCost + outputCost).toFixed(6));
}
