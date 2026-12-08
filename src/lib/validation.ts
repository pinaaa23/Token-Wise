import { z } from "zod";

export const providerInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Provider name must be at least 2 characters")
    .max(120),
  providerType: z.enum(["anthropic", "anthropic_compatible"]),
  baseUrl: z
    .string()
    .trim()
    .url("Base URL must be a valid URL")
    .refine(
      (url) =>
        url.startsWith("https://") ||
        url.startsWith("http://localhost") ||
        url.startsWith("http://127.0.0.1"),
      "Base URL must use HTTPS (or localhost HTTP for local proxies)"
    ),
  apiKey: z.string().trim().min(8, "API key is required").max(512),
  defaultModel: z.string().trim().min(2).max(120),
  apiVersion: z.string().trim().min(4).max(32).default("2023-06-01"),
  rpmLimit: z.number().int().positive().nullable().optional(),
  tpmLimit: z.number().int().positive().nullable().optional(),
  windowRequestLimit: z.number().int().positive().nullable().optional(),
  windowDurationSeconds: z
    .number()
    .int()
    .min(60, "Window duration must be at least 60 seconds")
    .max(2592000, "Window duration cannot exceed 30 days")
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
});

export const providerUpdateSchema = providerInputSchema
  .partial()
  .extend({
    apiKey: z.string().trim().min(8).max(512).optional(),
  });

export const gatewayMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1, "Message content cannot be empty"),
});

export const gatewayExecuteSchema = z.object({
  providerId: z.string().uuid("Valid providerId is required"),
  model: z.string().trim().min(2).max(120).optional(),
  systemPrompt: z.string().max(100_000).optional(),
  messages: z.array(gatewayMessageSchema).min(1, "At least one message is required"),
  maxTokens: z.number().int().min(1).max(128_000).default(1024),
  temperature: z.number().min(0).max(1).default(0.2),
  forceFresh: z.boolean().optional().default(false),
  optimizationId: z.string().uuid().optional(),
  baselineInputTokensOverride: z.number().int().positive().optional(),
  tokensSavedOptimizer: z.number().int().min(0).optional(),
  conversationId: z.string().uuid().optional(),
  tokensSavedContext: z.number().int().min(0).optional(),
});

export const optimizerAnalyzeSchema = z.object({
  prompt: z.string().min(1, "Prompt cannot be empty").max(200_000),
  modelId: z.string().trim().min(2).max(120).optional(),
  persist: z.boolean().optional().default(false),
  userAccepted: z.boolean().optional().default(false),
});

export const anthropicMessagesApiSchema = z
  .object({
    model: z.string().trim().min(2).max(120),
    max_tokens: z.number().int().min(1).max(128_000),
    system: z
      .union([
        z.string(),
        z.array(z.record(z.string(), z.unknown())),
      ])
      .optional(),
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.union([
            z.string(),
            z.array(z.record(z.string(), z.unknown())),
          ]),
        })
      )
      .min(1),
    temperature: z.number().min(0).max(1).optional(),
    top_p: z.number().min(0).max(1).optional(),
    stream: z.boolean().optional(),
    tools: z.array(z.record(z.string(), z.unknown())).optional(),
    tool_choice: z.record(z.string(), z.unknown()).optional(),
    stop_sequences: z.array(z.string()).optional(),
    thinking: z.record(z.string(), z.unknown()).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const anthropicCountTokensSchema = z
  .object({
    model: z.string().trim().min(2).max(120),
    system: z
      .union([z.string(), z.array(z.record(z.string(), z.unknown()))])
      .optional(),
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.union([
            z.string(),
            z.array(z.record(z.string(), z.unknown())),
          ]),
        })
      )
      .min(1),
    tools: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .passthrough();

export const cacheSettingsSchema = z.object({
  cacheEnabled: z.boolean(),
  defaultTtlSeconds: z.number().int().min(10).max(604800),
  maxCacheTemperature: z.number().min(0).max(1),
  bypassRealtimeKeywords: z.boolean(),
  customBypassPatterns: z.array(z.string().trim().min(1).max(100)).max(50),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(2).max(200),
  providerId: z.string().uuid().nullable().optional(),
  modelId: z.string().trim().min(2).max(120).default("claude-sonnet-4-20250514"),
  systemPrompt: z.string().max(100_000).optional(),
  tokenBudget: z.number().int().min(500).max(200_000).default(16_000),
  autoSummarizeThreshold: z.number().int().min(300).max(190_000).default(12_000),
});

export const addContextMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1, "Message content cannot be empty").max(100_000),
  isPinned: z.boolean().optional().default(false),
});

export const applyContextPruningSchema = z.object({
  duplicateIdsToPrune: z.array(z.string().uuid()).default([]),
  messageIdsToSummarize: z.array(z.string().uuid()).default([]),
  summaryText: z.string().max(50_000).nullable().optional(),
});
