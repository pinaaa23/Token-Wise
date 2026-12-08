import type { Prisma, RequestStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import type {
  RequestHistoryDetailView,
  RequestHistoryItemView,
} from "@/types";

export interface ListHistoryFilter {
  page?: number;
  pageSize?: number;
  status?: RequestStatus | "all";
  providerId?: string;
  search?: string;
}

export async function listRequestHistory(filter: ListHistoryFilter = {}) {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 25));
  const skip = (page - 1) * pageSize;

  const where: Prisma.RequestLogWhereInput = {};

  if (filter.status && filter.status !== "all") {
    where.status = filter.status;
  }
  if (filter.providerId && filter.providerId !== "all") {
    where.providerId = filter.providerId;
  }
  if (filter.search && filter.search.trim()) {
    const q = filter.search.trim();
    where.OR = [
      { rawPromptPreview: { contains: q, mode: "insensitive" } },
      { modelId: { contains: q, mode: "insensitive" } },
      { responseText: { contains: q, mode: "insensitive" } },
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.requestLog.count({ where }),
    prisma.requestLog.findMany({
      where,
      include: {
        provider: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }),
  ]);

  const items: RequestHistoryItemView[] = rows.map((row) => ({
    id: row.id,
    providerId: row.providerId,
    providerName: row.provider.name,
    modelId: row.modelId,
    requestSource: row.requestSource,
    status: row.status,
    cacheBypassReason: row.cacheBypassReason,
    rawPromptPreview: row.rawPromptPreview,
    responseText: row.responseText,
    errorMessage: row.errorMessage,
    baselineInputTokens: row.baselineInputTokens,
    actualInputTokens: row.actualInputTokens,
    actualOutputTokens: row.actualOutputTokens,
    servedOutputTokens: row.servedOutputTokens,
    tokensSavedOptimizer: row.tokensSavedOptimizer,
    tokensSavedContext: row.tokensSavedContext,
    tokensSavedCache: row.tokensSavedCache,
    actualCostUsd: Number(row.actualCostUsd),
    avoidedCostUsd: Number(row.avoidedCostUsd),
    latencyMs: row.latencyMs,
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getRequestHistoryDetail(
  id: string
): Promise<RequestHistoryDetailView | null> {
  const row = await prisma.requestLog.findUnique({
    where: { id },
    include: {
      provider: { select: { name: true } },
    },
  });

  if (!row) return null;

  return {
    id: row.id,
    providerId: row.providerId,
    providerName: row.provider.name,
    modelId: row.modelId,
    requestSource: row.requestSource,
    status: row.status,
    cacheBypassReason: row.cacheBypassReason,
    rawPromptPreview: row.rawPromptPreview,
    responseText: row.responseText,
    errorMessage: row.errorMessage,
    baselineInputTokens: row.baselineInputTokens,
    actualInputTokens: row.actualInputTokens,
    actualOutputTokens: row.actualOutputTokens,
    servedOutputTokens: row.servedOutputTokens,
    tokensSavedOptimizer: row.tokensSavedOptimizer,
    tokensSavedContext: row.tokensSavedContext,
    tokensSavedCache: row.tokensSavedCache,
    actualCostUsd: Number(row.actualCostUsd),
    avoidedCostUsd: Number(row.avoidedCostUsd),
    latencyMs: row.latencyMs,
    createdAt: row.createdAt.toISOString(),
    finalRequestPayload:
      (row.finalRequestPayload as Record<string, unknown>) ?? {},
    rateLimitSnapshot: row.rateLimitSnapshot
      ? (row.rateLimitSnapshot as Record<string, unknown>)
      : null,
    cacheEntryId: row.cacheEntryId,
  };
}
