import type { Prisma } from "@prisma/client";
import { sha256Hex } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  flattenAnthropicContentToText,
  type AnthropicContentBlock,
  type AnthropicMessageParam,
  type AnthropicSystemPrompt,
} from "@/services/providers/anthropic-client";
import type { CacheEntryView, CacheSettingsView } from "@/types";

export const DEFAULT_REALTIME_PATTERNS = [
  "today",
  "right now",
  "current time",
  "current date",
  "current price",
  "latest news",
  "breaking news",
  "live score",
  "stock price",
  "weather",
  "real-time",
  "realtime",
  "hari ini",
  "sekarang",
  "saat ini",
  "terbaru",
  "terkini",
  "harga hari ini",
  "kurs hari ini",
  "cuaca",
  "berita terbaru",
];

export interface CanonicalCacheInput {
  providerId: string;
  model: string;
  systemPrompt?: AnthropicSystemPrompt;
  messages: AnthropicMessageParam[];
  maxTokens: number;
  temperature: number;
  topP?: number;
  tools?: AnthropicContentBlock[];
  toolChoice?: Record<string, unknown>;
  contextHash?: string;
}

export interface CacheEligibilityResult {
  cacheable: boolean;
  reason: string | null;
}

function normalizeTextOrBlocks(
  value: string | AnthropicContentBlock[] | undefined
): unknown {
  if (!value) return "";
  if (typeof value === "string") {
    return value.replace(/\r\n/g, "\n").trim();
  }
  return value;
}

/**
 * Normalize request fields into a deterministic SHA-256 canonical key.
 * Any change in provider, model, system prompt, message history, tools,
 * temperature, maxTokens, topP, or contextHash produces a distinct cache key.
 */
export function computeCanonicalCacheKey(input: CanonicalCacheInput): string {
  const normalizedPayload = {
    providerId: input.providerId,
    model: input.model.trim(),
    systemPrompt: normalizeTextOrBlocks(input.systemPrompt),
    messages: input.messages.map((m) => ({
      role: m.role,
      content: normalizeTextOrBlocks(m.content),
    })),
    maxTokens: input.maxTokens,
    temperature: Number(input.temperature.toFixed(2)),
    topP: typeof input.topP === "number" ? Number(input.topP.toFixed(2)) : null,
    tools: input.tools && input.tools.length > 0 ? input.tools : null,
    toolChoice: input.toolChoice ?? null,
    contextHash: input.contextHash ?? null,
  };

  return sha256Hex(JSON.stringify(normalizedPayload));
}

/**
 * Determine whether a request may safely be served from / written to cache.
 * Prevents stale answers on tool-enabled agentic loops, real-time queries,
 * high-randomness sampling, or forceFresh.
 */
export function evaluateCacheEligibility(params: {
  settings: Pick<
    CacheSettingsView,
    | "cacheEnabled"
    | "maxCacheTemperature"
    | "bypassRealtimeKeywords"
    | "customBypassPatterns"
  >;
  temperature: number;
  forceFresh?: boolean;
  hasTools?: boolean;
  systemPrompt?: AnthropicSystemPrompt;
  messages: AnthropicMessageParam[];
}): CacheEligibilityResult {
  const {
    settings,
    temperature,
    forceFresh,
    hasTools,
    systemPrompt,
    messages,
  } = params;

  if (!settings.cacheEnabled) {
    return { cacheable: false, reason: "cache_disabled" };
  }

  if (forceFresh) {
    return { cacheable: false, reason: "force_fresh" };
  }

  if (hasTools) {
    return { cacheable: false, reason: "tools_present" };
  }

  if (temperature > settings.maxCacheTemperature) {
    return { cacheable: false, reason: "high_temperature" };
  }

  const combinedText = [
    flattenAnthropicContentToText(systemPrompt),
    ...messages.map((m) => flattenAnthropicContentToText(m.content)),
  ]
    .join("\n")
    .toLowerCase();

  if (settings.bypassRealtimeKeywords) {
    const matchedBuiltin = DEFAULT_REALTIME_PATTERNS.find((kw) =>
      combinedText.includes(kw)
    );
    if (matchedBuiltin) {
      return {
        cacheable: false,
        reason: `realtime_keyword:${matchedBuiltin}`,
      };
    }
  }

  const customMatch = settings.customBypassPatterns.find((pattern) => {
    const cleaned = pattern.trim().toLowerCase();
    return cleaned.length > 0 && combinedText.includes(cleaned);
  });

  if (customMatch) {
    return {
      cacheable: false,
      reason: `custom_pattern:${customMatch}`,
    };
  }

  return { cacheable: true, reason: null };
}

export async function getOrCreateCacheSettings(): Promise<CacheSettingsView> {
  let row = await prisma.cacheSettings.findFirst();
  if (!row) {
    row = await prisma.cacheSettings.create({
      data: {
        cacheEnabled: true,
        defaultTtlSeconds: 3600,
        maxCacheTemperature: 0.3,
        bypassRealtimeKeywords: true,
        customBypassPatterns: [],
      },
    });
  }

  return {
    id: row.id,
    cacheEnabled: row.cacheEnabled,
    defaultTtlSeconds: row.defaultTtlSeconds,
    maxCacheTemperature: Number(row.maxCacheTemperature),
    bypassRealtimeKeywords: row.bypassRealtimeKeywords,
    customBypassPatterns: Array.isArray(row.customBypassPatterns)
      ? row.customBypassPatterns.filter((x): x is string => typeof x === "string")
      : [],
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateCacheSettings(input: {
  cacheEnabled: boolean;
  defaultTtlSeconds: number;
  maxCacheTemperature: number;
  bypassRealtimeKeywords: boolean;
  customBypassPatterns: string[];
}): Promise<CacheSettingsView> {
  const existing = await getOrCreateCacheSettings();
  const updated = await prisma.cacheSettings.update({
    where: { id: existing.id },
    data: {
      cacheEnabled: input.cacheEnabled,
      defaultTtlSeconds: input.defaultTtlSeconds,
      maxCacheTemperature: input.maxCacheTemperature,
      bypassRealtimeKeywords: input.bypassRealtimeKeywords,
      customBypassPatterns: input.customBypassPatterns,
    },
  });

  return {
    id: updated.id,
    cacheEnabled: updated.cacheEnabled,
    defaultTtlSeconds: updated.defaultTtlSeconds,
    maxCacheTemperature: Number(updated.maxCacheTemperature),
    bypassRealtimeKeywords: updated.bypassRealtimeKeywords,
    customBypassPatterns: Array.isArray(updated.customBypassPatterns)
      ? updated.customBypassPatterns.filter((x): x is string => typeof x === "string")
      : [],
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function lookupValidCacheEntry(
  cacheKey: string,
  now = new Date()
) {
  const entry = await prisma.requestCache.findFirst({
    where: {
      cacheKey,
      expiresAt: { gt: now },
    },
  });

  if (!entry) return null;

  return prisma.requestCache.update({
    where: { id: entry.id },
    data: {
      hitCount: { increment: 1 },
      lastHitAt: now,
    },
  });
}

export async function storeCacheEntry(params: {
  cacheKey: string;
  providerId: string;
  modelId: string;
  promptPreview: string;
  responseText: string;
  rawResponse: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  ttlSeconds: number;
}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + params.ttlSeconds * 1000);

  return prisma.requestCache.upsert({
    where: { cacheKey: params.cacheKey },
    update: {
      responsePayload: {
        responseText: params.responseText,
        rawResponse: params.rawResponse,
      } as Prisma.InputJsonValue,
      requestPreview: {
        promptPreview: params.promptPreview,
      } as Prisma.InputJsonValue,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      estimatedCostUsd: params.estimatedCostUsd,
      ttlSeconds: params.ttlSeconds,
      expiresAt,
    },
    create: {
      cacheKey: params.cacheKey,
      providerId: params.providerId,
      modelId: params.modelId,
      requestPreview: {
        promptPreview: params.promptPreview,
      } as Prisma.InputJsonValue,
      responsePayload: {
        responseText: params.responseText,
        rawResponse: params.rawResponse,
      } as Prisma.InputJsonValue,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      estimatedCostUsd: params.estimatedCostUsd,
      ttlSeconds: params.ttlSeconds,
      expiresAt,
    },
  });
}

export async function listCacheOverview() {
  const now = new Date();
  const [settings, rows] = await Promise.all([
    getOrCreateCacheSettings(),
    prisma.requestCache.findMany({
      include: {
        provider: { select: { name: true } },
      },
      orderBy: [{ lastHitAt: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
  ]);

  const entries: CacheEntryView[] = rows.map((row) => {
    const reqPreview = (row.requestPreview ?? {}) as Record<string, unknown>;
    const respPayload = (row.responsePayload ?? {}) as Record<string, unknown>;
    const responseText =
      typeof respPayload.responseText === "string" ? respPayload.responseText : "";

    return {
      id: row.id,
      cacheKey: row.cacheKey,
      providerId: row.providerId,
      providerName: row.provider.name,
      modelId: row.modelId,
      promptPreview:
        typeof reqPreview.promptPreview === "string"
          ? reqPreview.promptPreview
          : "",
      responsePreview:
        responseText.length > 220
          ? `${responseText.slice(0, 217)}...`
          : responseText,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      estimatedCostUsd: Number(row.estimatedCostUsd),
      hitCount: row.hitCount,
      ttlSeconds: row.ttlSeconds,
      isExpired: row.expiresAt.getTime() <= now.getTime(),
      expiresAt: row.expiresAt.toISOString(),
      lastHitAt: row.lastHitAt ? row.lastHitAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  const activeEntries = entries.filter((e) => !e.isExpired).length;
  const expiredEntries = entries.filter((e) => e.isExpired).length;
  const totalHits = entries.reduce((sum, e) => sum + e.hitCount, 0);
  const totalAvoidedCostUsd = Number(
    entries
      .reduce((sum, e) => sum + e.hitCount * e.estimatedCostUsd, 0)
      .toFixed(6)
  );

  return {
    settings,
    summary: {
      totalEntries: entries.length,
      activeEntries,
      expiredEntries,
      totalHits,
      totalAvoidedCostUsd,
    },
    entries,
  };
}

export async function deleteCacheEntryById(id: string): Promise<boolean> {
  const existing = await prisma.requestCache.findUnique({ where: { id } });
  if (!existing) return false;
  await prisma.requestCache.delete({ where: { id } });
  return true;
}

export async function clearCacheEntries(scope: "all" | "expired") {
  if (scope === "expired") {
    const res = await prisma.requestCache.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    return res.count;
  }

  const res = await prisma.requestCache.deleteMany({});
  return res.count;
}
