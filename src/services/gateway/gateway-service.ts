import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { calculateCostUsd, resolveModelPricing } from "@/lib/pricing";
import { estimateTextTokens } from "@/lib/tokenizer";
import {
  computeCanonicalCacheKey,
  evaluateCacheEligibility,
  getOrCreateCacheSettings,
  lookupValidCacheEntry,
  storeCacheEntry,
} from "@/services/cache/cache-service";
import {
  addMessageToConversation,
  getConversationDetail,
} from "@/services/context/context-service";
import {
  flattenAnthropicContentToText,
  openAnthropicStream,
  sendAnthropicMessage,
  type AnthropicContentBlock,
  type AnthropicMessageParam,
  type AnthropicSystemPrompt,
} from "@/services/providers/anthropic-client";
import { getDecryptedProviderCredentials } from "@/services/providers/provider-service";
import { getProviderRollingQuota } from "@/services/providers/quota-service";
import type { GatewayExecuteResult, RollingWindowQuotaStatus } from "@/types";
import {
  AnthropicSseAccumulator,
  createCachedAnthropicSseStream,
} from "./sse-stream";

export interface ExecuteGatewayInput {
  providerId?: string;
  model?: string;
  systemPrompt?: AnthropicSystemPrompt;
  messages: AnthropicMessageParam[];
  maxTokens: number;
  temperature?: number;
  topP?: number;
  tools?: AnthropicContentBlock[];
  toolChoice?: Record<string, unknown>;
  stopSequences?: string[];
  thinking?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  anthropicBeta?: string | null;
  extraFields?: Record<string, unknown>;
  forceFresh?: boolean;
  optimizationId?: string;
  baselineInputTokensOverride?: number;
  tokensSavedOptimizer?: number;
  conversationId?: string;
  tokensSavedContext?: number;
  requestSource: "workbench" | "gateway_api";
}

export type GatewayExecutionOutcome =
  | {
      ok: true;
      result: GatewayExecuteResult;
      rawAnthropicResponse: Record<string, unknown>;
    }
  | {
      ok: false;
      httpStatus: number;
      errorCode: string;
      errorMessage: string;
      requestLogId?: string;
      quota?: RollingWindowQuotaStatus;
    };

export type GatewayStreamOutcome =
  | {
      ok: true;
      stream: ReadableStream<Uint8Array>;
      cacheStatus: "HIT" | "MISS" | "BYPASS";
      quotaRemaining: number | null;
    }
  | {
      ok: false;
      httpStatus: number;
      errorCode: string;
      errorMessage: string;
      quota?: RollingWindowQuotaStatus;
    };

const inFlightRequests = new Map<string, Promise<GatewayExecutionOutcome>>();

function buildPromptPreview(
  messages: AnthropicMessageParam[],
  systemPrompt?: AnthropicSystemPrompt
): string {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const base =
    flattenAnthropicContentToText(lastUser?.content) ||
    flattenAnthropicContentToText(messages[0]?.content) ||
    flattenAnthropicContentToText(systemPrompt);
  return base.length > 280 ? `${base.slice(0, 277)}...` : base;
}

function estimateStructuredTokens(
  messages: AnthropicMessageParam[],
  systemPrompt?: AnthropicSystemPrompt
): number {
  let total = 0;
  const sysText = flattenAnthropicContentToText(systemPrompt);
  if (sysText) total += estimateTextTokens(sysText) + 6;
  for (const msg of messages) {
    total += estimateTextTokens(flattenAnthropicContentToText(msg.content)) + 4;
  }
  return total + 3;
}

async function resolveModelCostProfile(providerId: string, modelId: string) {
  const dbConfig = await prisma.modelConfig.findFirst({
    where: {
      modelId,
      isEnabled: true,
      OR: [{ providerId }, { providerId: null }],
    },
    orderBy: { providerId: "desc" },
  });

  if (!dbConfig) {
    return resolveModelPricing(modelId);
  }

  return resolveModelPricing(modelId, {
    displayName: dbConfig.displayName,
    contextWindow: dbConfig.contextWindow,
    maxOutputTokens: dbConfig.maxOutputTokens,
    inputCostPerMtok: Number(dbConfig.inputCostPerMtok),
    outputCostPerMtok: Number(dbConfig.outputCostPerMtok),
    supportsCountTokens: dbConfig.supportsCountTokens,
  });
}

async function prepareContextAndPayload(input: ExecuteGatewayInput) {
  let effectiveSystemPrompt = input.systemPrompt;
  let effectiveMessages = input.messages;

  if (input.conversationId) {
    const thread = await getConversationDetail(input.conversationId);
    if (thread) {
      if (!effectiveSystemPrompt && thread.systemPrompt) {
        effectiveSystemPrompt = thread.systemPrompt;
      }
      const activeHistory: AnthropicMessageParam[] = thread.messages
        .filter((m) => !m.isPruned && !m.isSummarized && m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        }));
      const summaryBlocks = thread.messages
        .filter((m) => !m.isPruned && !m.isSummarized && m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      if (summaryBlocks && typeof effectiveSystemPrompt !== "object") {
        effectiveSystemPrompt = effectiveSystemPrompt
          ? `${effectiveSystemPrompt}\n\n${summaryBlocks}`
          : summaryBlocks;
      }
      effectiveMessages = [...activeHistory, ...input.messages];
    }
  }

  return { effectiveSystemPrompt, effectiveMessages };
}

export async function executeGatewayRequest(
  input: ExecuteGatewayInput
): Promise<GatewayExecutionOutcome> {
  const startedAt = Date.now();
  const credentials = await getDecryptedProviderCredentials(input.providerId);
  if (!credentials) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: "provider_not_found",
      errorMessage:
        "No active API provider found. Configure a provider in API Management first.",
    };
  }

  const { provider, apiKey } = credentials;
  if (!provider.isActive) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: "provider_inactive",
      errorMessage: `Provider "${provider.name}" is currently disabled.`,
    };
  }

  const { effectiveSystemPrompt, effectiveMessages } =
    await prepareContextAndPayload(input);
  const targetModel = input.model?.trim() || provider.defaultModel;
  const effectiveTemp = input.temperature ?? 0.2;
  const hasTools = Boolean(input.tools && input.tools.length > 0);
  const tokensSavedOptimizer = Math.max(0, input.tokensSavedOptimizer ?? 0);
  const tokensSavedContext = Math.max(0, input.tokensSavedContext ?? 0);

  const estimatedPayloadTokens = estimateStructuredTokens(
    effectiveMessages,
    effectiveSystemPrompt
  );
  const baselineInputTokens = Math.max(
    estimatedPayloadTokens + tokensSavedOptimizer + tokensSavedContext,
    input.baselineInputTokensOverride ?? estimatedPayloadTokens
  );

  const rawPromptPreview = buildPromptPreview(
    input.messages,
    effectiveSystemPrompt
  );
  const sanitizedPayload = {
    model: targetModel,
    max_tokens: input.maxTokens,
    temperature: effectiveTemp,
    ...(effectiveSystemPrompt ? { system: effectiveSystemPrompt } : {}),
    ...(hasTools ? { toolsCount: input.tools?.length ?? 0 } : {}),
    messages: effectiveMessages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  } as unknown as Prisma.InputJsonObject;

  const pricing = await resolveModelCostProfile(provider.id, targetModel);
  const cacheSettings = await getOrCreateCacheSettings();
  const cacheEligibility = evaluateCacheEligibility({
    settings: cacheSettings,
    temperature: effectiveTemp,
    forceFresh: input.forceFresh,
    hasTools,
    systemPrompt: effectiveSystemPrompt,
    messages: effectiveMessages,
  });

  const cacheKey = computeCanonicalCacheKey({
    providerId: provider.id,
    model: targetModel,
    systemPrompt: effectiveSystemPrompt,
    messages: effectiveMessages,
    maxTokens: input.maxTokens,
    temperature: effectiveTemp,
    topP: input.topP,
    tools: input.tools,
    toolChoice: input.toolChoice,
    contextHash: input.conversationId,
  });

  // 1. Intelligent Cache lookup
  if (cacheEligibility.cacheable) {
    const cachedEntry = await lookupValidCacheEntry(cacheKey);
    if (cachedEntry) {
      const payload = (cachedEntry.responsePayload ?? {}) as Record<
        string,
        unknown
      >;
      const responseText =
        typeof payload.responseText === "string" ? payload.responseText : "";
      const rawResponse =
        payload.rawResponse && typeof payload.rawResponse === "object"
          ? (payload.rawResponse as Record<string, unknown>)
          : {
              id: `cache_${cachedEntry.id}`,
              model: cachedEntry.modelId,
              content: [{ type: "text", text: responseText }],
              usage: {
                input_tokens: cachedEntry.inputTokens,
                output_tokens: cachedEntry.outputTokens,
              },
            };

      const latencyMs = Math.max(1, Date.now() - startedAt);
      const tokensSavedCache =
        cachedEntry.inputTokens + cachedEntry.outputTokens;
      const avoidedCostUsd = Number(
        (
          Number(cachedEntry.estimatedCostUsd) +
          calculateCostUsd(tokensSavedOptimizer + tokensSavedContext, 0, pricing)
        ).toFixed(6)
      );

      const cacheHitLog = await prisma.requestLog.create({
        data: {
          providerId: provider.id,
          conversationId: input.conversationId ?? null,
          optimizationId: input.optimizationId ?? null,
          cacheEntryId: cachedEntry.id,
          modelId: cachedEntry.modelId,
          requestSource: input.requestSource,
          status: "cache_hit",
          cacheBypassReason: null,
          rawPromptPreview,
          finalRequestPayload: sanitizedPayload,
          responseText,
          baselineInputTokens,
          actualInputTokens: 0,
          actualOutputTokens: 0,
          servedOutputTokens: cachedEntry.outputTokens,
          tokensSavedOptimizer,
          tokensSavedContext,
          tokensSavedCache,
          actualCostUsd: 0,
          avoidedCostUsd,
          latencyMs,
        },
      });

      const currentQuota = await getProviderRollingQuota({
        providerId: provider.id,
        windowRequestLimit: provider.windowRequestLimit,
        windowDurationSeconds: provider.windowDurationSeconds,
      });

      return {
        ok: true,
        rawAnthropicResponse: rawResponse,
        result: {
          requestLogId: cacheHitLog.id,
          providerId: provider.id,
          providerName: provider.name,
          model: cachedEntry.modelId,
          status: "cache_hit",
          responseText,
          inputTokens: 0,
          outputTokens: cachedEntry.outputTokens,
          tokensSavedCache,
          tokensSavedOptimizer,
          tokensSavedContext,
          actualCostUsd: 0,
          avoidedCostUsd,
          latencyMs,
          cacheBypassReason: null,
          quota: currentQuota,
        },
      };
    }
  }

  // 2. Coalesce concurrent identical cacheable calls into a single upstream request.
  const inflightKey = cacheEligibility.cacheable ? cacheKey : null;
  if (inflightKey) {
    const existingFlight = inFlightRequests.get(inflightKey);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const bypassReason = cacheEligibility.cacheable
    ? "cache_miss"
    : cacheEligibility.reason;

  const executionPromise = (async (): Promise<GatewayExecutionOutcome> => {
    const currentQuota = await getProviderRollingQuota({
      providerId: provider.id,
      windowRequestLimit: provider.windowRequestLimit,
      windowDurationSeconds: provider.windowDurationSeconds,
    });

    if (currentQuota.isExhausted) {
      const blockedLog = await prisma.requestLog.create({
        data: {
          providerId: provider.id,
          conversationId: input.conversationId ?? null,
          optimizationId: input.optimizationId ?? null,
          modelId: targetModel,
          requestSource: input.requestSource,
          status: "quota_blocked",
          cacheBypassReason: bypassReason,
          rawPromptPreview,
          finalRequestPayload: sanitizedPayload,
          errorMessage: `Rolling window quota exhausted (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}).`,
          baselineInputTokens,
          actualInputTokens: 0,
          actualOutputTokens: 0,
          servedOutputTokens: 0,
          actualCostUsd: 0,
          avoidedCostUsd: 0,
          latencyMs: Math.max(0, Date.now() - startedAt),
        },
      });

      return {
        ok: false,
        httpStatus: 429,
        errorCode: "rolling_window_quota_exhausted",
        errorMessage: currentQuota.nextSlotRecoveryAt
          ? `Rolling window quota reached (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}). Next slot recovers at ${currentQuota.nextSlotRecoveryAt}.`
          : `Rolling window quota reached (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}).`,
        requestLogId: blockedLog.id,
        quota: currentQuota,
      };
    }

    const upstreamResult = await sendAnthropicMessage({
      baseUrl: provider.baseUrl,
      apiKey,
      apiVersion: provider.apiVersion,
      anthropicBeta: input.anthropicBeta,
      payload: {
        model: targetModel,
        max_tokens: input.maxTokens,
        system: effectiveSystemPrompt,
        messages: effectiveMessages,
        temperature: input.temperature,
        top_p: input.topP,
        tools: input.tools,
        tool_choice: input.toolChoice,
        stop_sequences: input.stopSequences,
        thinking: input.thinking,
        metadata: input.metadata,
        extraFields: input.extraFields,
      },
    });

    if (!upstreamResult.ok) {
      const failedStatus = upstreamResult.isRateLimited ? "rate_limited" : "error";
      const failedLog = await prisma.requestLog.create({
        data: {
          providerId: provider.id,
          conversationId: input.conversationId ?? null,
          optimizationId: input.optimizationId ?? null,
          modelId: targetModel,
          requestSource: input.requestSource,
          status: failedStatus,
          cacheBypassReason: bypassReason,
          rawPromptPreview,
          finalRequestPayload: sanitizedPayload,
          errorMessage: upstreamResult.errorMessage,
          baselineInputTokens,
          actualInputTokens: 0,
          actualOutputTokens: 0,
          servedOutputTokens: 0,
          actualCostUsd: 0,
          avoidedCostUsd: 0,
          latencyMs: upstreamResult.latencyMs,
          rateLimitSnapshot:
            upstreamResult.rateLimits as unknown as Prisma.InputJsonValue,
        },
      });

      const refreshedQuota = await getProviderRollingQuota({
        providerId: provider.id,
        windowRequestLimit: provider.windowRequestLimit,
        windowDurationSeconds: provider.windowDurationSeconds,
      });

      return {
        ok: false,
        httpStatus: upstreamResult.httpStatus || 502,
        errorCode: upstreamResult.errorCode,
        errorMessage: upstreamResult.errorMessage,
        requestLogId: failedLog.id,
        quota: refreshedQuota,
      };
    }

    const actualCostUsd = calculateCostUsd(
      upstreamResult.inputTokens,
      upstreamResult.outputTokens,
      pricing
    );
    const avoidedCostUsd = calculateCostUsd(
      tokensSavedOptimizer + tokensSavedContext,
      0,
      pricing
    );

    let storedCacheId: string | null = null;
    if (cacheEligibility.cacheable) {
      const cached = await storeCacheEntry({
        cacheKey,
        providerId: provider.id,
        modelId: upstreamResult.model,
        promptPreview: rawPromptPreview,
        responseText: upstreamResult.responseText,
        rawResponse: upstreamResult.rawResponse,
        inputTokens: upstreamResult.inputTokens,
        outputTokens: upstreamResult.outputTokens,
        estimatedCostUsd: actualCostUsd,
        ttlSeconds: cacheSettings.defaultTtlSeconds,
      });
      storedCacheId = cached.id;
    }

    const savedLog = await prisma.requestLog.create({
      data: {
        providerId: provider.id,
        conversationId: input.conversationId ?? null,
        optimizationId: input.optimizationId ?? null,
        cacheEntryId: storedCacheId,
        modelId: upstreamResult.model,
        requestSource: input.requestSource,
        status: "api_success",
        cacheBypassReason: bypassReason,
        rawPromptPreview,
        finalRequestPayload: sanitizedPayload,
        responseText: upstreamResult.responseText,
        baselineInputTokens: Math.max(
          baselineInputTokens,
          upstreamResult.inputTokens + tokensSavedOptimizer + tokensSavedContext
        ),
        actualInputTokens: upstreamResult.inputTokens,
        actualOutputTokens: upstreamResult.outputTokens,
        servedOutputTokens: upstreamResult.outputTokens,
        tokensSavedOptimizer,
        tokensSavedContext,
        tokensSavedCache: 0,
        actualCostUsd,
        avoidedCostUsd,
        latencyMs: upstreamResult.latencyMs,
        rateLimitSnapshot:
          upstreamResult.rateLimits as unknown as Prisma.InputJsonValue,
      },
    });

    if (input.conversationId) {
      const lastUserMessage = [...input.messages]
        .reverse()
        .find((m) => m.role === "user");
      const userText = flattenAnthropicContentToText(lastUserMessage?.content);
      if (userText) {
        await addMessageToConversation(input.conversationId, {
          role: "user",
          content: userText,
        });
      }
      if (upstreamResult.responseText) {
        await addMessageToConversation(input.conversationId, {
          role: "assistant",
          content: upstreamResult.responseText,
        });
      }
    }

    const refreshedQuota = await getProviderRollingQuota({
      providerId: provider.id,
      windowRequestLimit: provider.windowRequestLimit,
      windowDurationSeconds: provider.windowDurationSeconds,
    });

    return {
      ok: true,
      rawAnthropicResponse: upstreamResult.rawResponse,
      result: {
        requestLogId: savedLog.id,
        providerId: provider.id,
        providerName: provider.name,
        model: upstreamResult.model,
        status: "api_success",
        responseText: upstreamResult.responseText,
        inputTokens: upstreamResult.inputTokens,
        outputTokens: upstreamResult.outputTokens,
        tokensSavedCache: 0,
        tokensSavedOptimizer,
        tokensSavedContext,
        actualCostUsd,
        avoidedCostUsd,
        latencyMs: upstreamResult.latencyMs,
        cacheBypassReason: bypassReason,
        quota: refreshedQuota,
      },
    };
  })();

  if (inflightKey) {
    inFlightRequests.set(inflightKey, executionPromise);
    try {
      return await executionPromise;
    } finally {
      inFlightRequests.delete(inflightKey);
    }
  }

  return executionPromise;
}

/**
 * Streaming gateway execution for SSE clients such as Claude Code in VS Code.
 */
export async function executeGatewayStreamRequest(
  input: ExecuteGatewayInput
): Promise<GatewayStreamOutcome> {
  const startedAt = Date.now();
  const credentials = await getDecryptedProviderCredentials(input.providerId);
  if (!credentials) {
    return {
      ok: false,
      httpStatus: 404,
      errorCode: "provider_not_found",
      errorMessage:
        "No active API provider found. Configure a provider in API Management first.",
    };
  }

  const { provider, apiKey } = credentials;
  if (!provider.isActive) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: "provider_inactive",
      errorMessage: `Provider "${provider.name}" is currently disabled.`,
    };
  }

  const { effectiveSystemPrompt, effectiveMessages } =
    await prepareContextAndPayload(input);
  const targetModel = input.model?.trim() || provider.defaultModel;
  const effectiveTemp = input.temperature ?? 0.2;
  const hasTools = Boolean(input.tools && input.tools.length > 0);
  const baselineInputTokens = estimateStructuredTokens(
    effectiveMessages,
    effectiveSystemPrompt
  );
  const rawPromptPreview = buildPromptPreview(
    input.messages,
    effectiveSystemPrompt
  );
  const sanitizedPayload = {
    model: targetModel,
    max_tokens: input.maxTokens,
    stream: true,
    temperature: effectiveTemp,
    ...(hasTools ? { toolsCount: input.tools?.length ?? 0 } : {}),
    messages: effectiveMessages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  } as unknown as Prisma.InputJsonObject;

  const pricing = await resolveModelCostProfile(provider.id, targetModel);
  const cacheSettings = await getOrCreateCacheSettings();
  const cacheEligibility = evaluateCacheEligibility({
    settings: cacheSettings,
    temperature: effectiveTemp,
    forceFresh: input.forceFresh,
    hasTools,
    systemPrompt: effectiveSystemPrompt,
    messages: effectiveMessages,
  });

  const cacheKey = computeCanonicalCacheKey({
    providerId: provider.id,
    model: targetModel,
    systemPrompt: effectiveSystemPrompt,
    messages: effectiveMessages,
    maxTokens: input.maxTokens,
    temperature: effectiveTemp,
    topP: input.topP,
    tools: input.tools,
    toolChoice: input.toolChoice,
    contextHash: input.conversationId,
  });

  // 1. Serve cached SSE replay immediately with 0 upstream quota consumption.
  if (cacheEligibility.cacheable) {
    const cachedEntry = await lookupValidCacheEntry(cacheKey);
    if (cachedEntry) {
      const payload = (cachedEntry.responsePayload ?? {}) as Record<
        string,
        unknown
      >;
      const responseText =
        typeof payload.responseText === "string" ? payload.responseText : "";
      const tokensSavedCache =
        cachedEntry.inputTokens + cachedEntry.outputTokens;
      const avoidedCostUsd = Number(cachedEntry.estimatedCostUsd);

      await prisma.requestLog.create({
        data: {
          providerId: provider.id,
          modelId: cachedEntry.modelId,
          cacheEntryId: cachedEntry.id,
          requestSource: input.requestSource,
          status: "cache_hit",
          cacheBypassReason: null,
          rawPromptPreview,
          finalRequestPayload: sanitizedPayload,
          responseText,
          baselineInputTokens,
          actualInputTokens: 0,
          actualOutputTokens: 0,
          servedOutputTokens: cachedEntry.outputTokens,
          tokensSavedCache,
          actualCostUsd: 0,
          avoidedCostUsd,
          latencyMs: Math.max(1, Date.now() - startedAt),
        },
      });

      const quota = await getProviderRollingQuota({
        providerId: provider.id,
        windowRequestLimit: provider.windowRequestLimit,
        windowDurationSeconds: provider.windowDurationSeconds,
      });

      return {
        ok: true,
        cacheStatus: "HIT",
        quotaRemaining: quota.requestsRemaining,
        stream: createCachedAnthropicSseStream({
          responseId: `msg_cache_${cachedEntry.id}`,
          model: cachedEntry.modelId,
          responseText,
          inputTokens: cachedEntry.inputTokens,
          outputTokens: cachedEntry.outputTokens,
        }),
      };
    }
  }

  const bypassReason = cacheEligibility.cacheable
    ? "cache_miss"
    : cacheEligibility.reason;

  // 2. Enforce rolling window quota before opening upstream SSE stream.
  const currentQuota = await getProviderRollingQuota({
    providerId: provider.id,
    windowRequestLimit: provider.windowRequestLimit,
    windowDurationSeconds: provider.windowDurationSeconds,
  });

  if (currentQuota.isExhausted) {
    await prisma.requestLog.create({
      data: {
        providerId: provider.id,
        modelId: targetModel,
        requestSource: input.requestSource,
        status: "quota_blocked",
        cacheBypassReason: bypassReason,
        rawPromptPreview,
        finalRequestPayload: sanitizedPayload,
        errorMessage: `Rolling window quota exhausted (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}).`,
        baselineInputTokens,
        actualInputTokens: 0,
        actualOutputTokens: 0,
        servedOutputTokens: 0,
        actualCostUsd: 0,
        avoidedCostUsd: 0,
        latencyMs: Math.max(0, Date.now() - startedAt),
      },
    });

    return {
      ok: false,
      httpStatus: 429,
      errorCode: "rolling_window_quota_exhausted",
      errorMessage: currentQuota.nextSlotRecoveryAt
        ? `Rolling window quota reached (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}). Next slot recovers at ${currentQuota.nextSlotRecoveryAt}.`
        : `Rolling window quota reached (${currentQuota.requestsUsed}/${currentQuota.windowRequestLimit}).`,
      quota: currentQuota,
    };
  }

  // 3. Open upstream SSE stream and pass bytes through immediately while collecting telemetry.
  const streamOpen = await openAnthropicStream({
    baseUrl: provider.baseUrl,
    apiKey,
    apiVersion: provider.apiVersion,
    anthropicBeta: input.anthropicBeta,
    payload: {
      model: targetModel,
      max_tokens: input.maxTokens,
      system: effectiveSystemPrompt,
      messages: effectiveMessages,
      temperature: input.temperature,
      top_p: input.topP,
      stream: true,
      tools: input.tools,
      tool_choice: input.toolChoice,
      stop_sequences: input.stopSequences,
      thinking: input.thinking,
      metadata: input.metadata,
      extraFields: input.extraFields,
    },
  });

  if (!streamOpen.ok) {
    const failedStatus = streamOpen.isRateLimited ? "rate_limited" : "error";
    await prisma.requestLog.create({
      data: {
        providerId: provider.id,
        modelId: targetModel,
        requestSource: input.requestSource,
        status: failedStatus,
        cacheBypassReason: bypassReason,
        rawPromptPreview,
        finalRequestPayload: sanitizedPayload,
        errorMessage: streamOpen.errorMessage,
        baselineInputTokens,
        actualInputTokens: 0,
        actualOutputTokens: 0,
        servedOutputTokens: 0,
        actualCostUsd: 0,
        avoidedCostUsd: 0,
        latencyMs: streamOpen.latencyMs,
        rateLimitSnapshot:
          streamOpen.rateLimits as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      ok: false,
      httpStatus: streamOpen.httpStatus || 502,
      errorCode: streamOpen.errorCode,
      errorMessage: streamOpen.errorMessage,
      quota: currentQuota,
    };
  }

  const accumulator = new AnthropicSseAccumulator(targetModel);
  const decoder = new TextDecoder();

  const teeTransform = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      accumulator.feed(decoder.decode(chunk, { stream: true }));
    },
    async flush() {
      const telemetry = accumulator.finalize();
      const latencyMs = Math.max(1, Date.now() - streamOpen.startedAt);
      const actualCostUsd = calculateCostUsd(
        telemetry.inputTokens,
        telemetry.outputTokens,
        pricing
      );

      let storedCacheId: string | null = null;
      if (cacheEligibility.cacheable && telemetry.responseText) {
        const cached = await storeCacheEntry({
          cacheKey,
          providerId: provider.id,
          modelId: telemetry.model,
          promptPreview: rawPromptPreview,
          responseText: telemetry.responseText,
          rawResponse: {
            id: telemetry.responseId,
            type: "message",
            role: "assistant",
            model: telemetry.model,
            content: [{ type: "text", text: telemetry.responseText }],
            stop_reason: telemetry.stopReason,
            usage: {
              input_tokens: telemetry.inputTokens,
              output_tokens: telemetry.outputTokens,
            },
          },
          inputTokens: telemetry.inputTokens,
          outputTokens: telemetry.outputTokens,
          estimatedCostUsd: actualCostUsd,
          ttlSeconds: cacheSettings.defaultTtlSeconds,
        });
        storedCacheId = cached.id;
      }

      await prisma.requestLog.create({
        data: {
          providerId: provider.id,
          cacheEntryId: storedCacheId,
          modelId: telemetry.model,
          requestSource: input.requestSource,
          status: "api_success",
          cacheBypassReason: bypassReason,
          rawPromptPreview,
          finalRequestPayload: sanitizedPayload,
          responseText: telemetry.responseText || "[streamed tool/content blocks]",
          baselineInputTokens: Math.max(
            baselineInputTokens,
            telemetry.inputTokens
          ),
          actualInputTokens: telemetry.inputTokens,
          actualOutputTokens: telemetry.outputTokens,
          servedOutputTokens: telemetry.outputTokens,
          tokensSavedCache: 0,
          actualCostUsd,
          avoidedCostUsd: 0,
          latencyMs,
          rateLimitSnapshot:
            streamOpen.rateLimits as unknown as Prisma.InputJsonValue,
        },
      });
    },
  });

  const pipedStream = streamOpen.body.pipeThrough(teeTransform);

  return {
    ok: true,
    cacheStatus: cacheEligibility.cacheable ? "MISS" : "BYPASS",
    quotaRemaining: currentQuota.requestsRemaining,
    stream: pipedStream,
  };
}
