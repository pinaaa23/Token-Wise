import { prisma } from "@/lib/db";
import { listProvidersWithQuota } from "@/services/providers/provider-service";

export type AnalyticsRange = "7d" | "30d" | "90d";

export interface AnalyticsLogRecord {
  id: string;
  providerId: string;
  providerName: string;
  modelId: string;
  status: "api_success" | "cache_hit" | "rate_limited" | "quota_blocked" | "error";
  baselineInputTokens: number;
  actualInputTokens: number;
  actualOutputTokens: number;
  servedOutputTokens: number;
  tokensSavedOptimizer: number;
  tokensSavedContext: number;
  tokensSavedCache: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
  latencyMs: number;
  createdAt: Date;
}

export interface DailyAnalyticsPoint {
  date: string;
  requests: number;
  upstreamRequests: number;
  cacheHits: number;
  baselineTokens: number;
  actualTokens: number;
  tokensSaved: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
}

export interface MonthlyAnalyticsPoint {
  month: string;
  requests: number;
  cacheHits: number;
  actualTokens: number;
  tokensSaved: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
}

export interface ModelBreakdownRow {
  modelId: string;
  requests: number;
  cacheHits: number;
  inputTokens: number;
  outputTokens: number;
  tokensSaved: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
}

export interface AnalyticsSnapshot {
  range: AnalyticsRange;
  summary: {
    totalRequests: number;
    upstreamRequests: number;
    cacheHitRequests: number;
    quotaBlockedRequests: number;
    cacheHitRatePercent: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    servedOutputTokens: number;
    baselineInputTokens: number;
    tokensSavedOptimizer: number;
    tokensSavedContext: number;
    tokensSavedCache: number;
    totalTokensSaved: number;
    optimizationReductionPercent: number;
    estimatedApiCostUsd: number;
    avoidedCostUsd: number;
    averageLatencyMs: number;
  };
  dailySeries: DailyAnalyticsPoint[];
  monthlySeries: MonthlyAnalyticsPoint[];
  modelBreakdown: ModelBreakdownRow[];
}

export function rangeToDays(range: AnalyticsRange): number {
  if (range === "90d") return 90;
  if (range === "30d") return 30;
  return 7;
}

/**
 * Pure aggregation engine computing Dashboard & Usage Analytics metrics strictly
 * from actual recorded RequestLog rows (zero fabricated or extrapolated numbers).
 */
export function computeAnalyticsFromLogs(
  logs: AnalyticsLogRecord[],
  range: AnalyticsRange
): AnalyticsSnapshot {
  let upstreamRequests = 0;
  let cacheHitRequests = 0;
  let quotaBlockedRequests = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let servedOutputTokens = 0;
  let baselineInputTokens = 0;
  let tokensSavedOptimizer = 0;
  let tokensSavedContext = 0;
  let tokensSavedCache = 0;
  let estimatedApiCostUsd = 0;
  let avoidedCostUsd = 0;
  let latencySum = 0;
  let latencyCount = 0;

  const dailyMap = new Map<string, DailyAnalyticsPoint>();
  const monthlyMap = new Map<string, MonthlyAnalyticsPoint>();
  const modelMap = new Map<string, ModelBreakdownRow>();

  for (const log of logs) {
    const isCacheHit = log.status === "cache_hit";
    const isBlocked = log.status === "quota_blocked";
    const isUpstream =
      log.status === "api_success" ||
      log.status === "rate_limited" ||
      log.status === "error";

    if (isUpstream) upstreamRequests += 1;
    if (isCacheHit) cacheHitRequests += 1;
    if (isBlocked) quotaBlockedRequests += 1;

    totalInputTokens += log.actualInputTokens;
    totalOutputTokens += log.actualOutputTokens;
    servedOutputTokens += log.servedOutputTokens;
    baselineInputTokens += log.baselineInputTokens;
    tokensSavedOptimizer += log.tokensSavedOptimizer;
    tokensSavedContext += log.tokensSavedContext;
    tokensSavedCache += log.tokensSavedCache;
    estimatedApiCostUsd += log.actualCostUsd;
    avoidedCostUsd += log.avoidedCostUsd;

    if (log.latencyMs > 0) {
      latencySum += log.latencyMs;
      latencyCount += 1;
    }

    const isoDate = log.createdAt.toISOString().slice(0, 10);
    const isoMonth = isoDate.slice(0, 7);
    const rowSaved =
      log.tokensSavedOptimizer + log.tokensSavedContext + log.tokensSavedCache;

    const daily = dailyMap.get(isoDate) ?? {
      date: isoDate,
      requests: 0,
      upstreamRequests: 0,
      cacheHits: 0,
      baselineTokens: 0,
      actualTokens: 0,
      tokensSaved: 0,
      actualCostUsd: 0,
      avoidedCostUsd: 0,
    };
    daily.requests += 1;
    if (isUpstream) daily.upstreamRequests += 1;
    if (isCacheHit) daily.cacheHits += 1;
    daily.baselineTokens += log.baselineInputTokens;
    daily.actualTokens += log.actualInputTokens + log.actualOutputTokens;
    daily.tokensSaved += rowSaved;
    daily.actualCostUsd = Number((daily.actualCostUsd + log.actualCostUsd).toFixed(6));
    daily.avoidedCostUsd = Number((daily.avoidedCostUsd + log.avoidedCostUsd).toFixed(6));
    dailyMap.set(isoDate, daily);

    const monthly = monthlyMap.get(isoMonth) ?? {
      month: isoMonth,
      requests: 0,
      cacheHits: 0,
      actualTokens: 0,
      tokensSaved: 0,
      actualCostUsd: 0,
      avoidedCostUsd: 0,
    };
    monthly.requests += 1;
    if (isCacheHit) monthly.cacheHits += 1;
    monthly.actualTokens += log.actualInputTokens + log.actualOutputTokens;
    monthly.tokensSaved += rowSaved;
    monthly.actualCostUsd = Number(
      (monthly.actualCostUsd + log.actualCostUsd).toFixed(6)
    );
    monthly.avoidedCostUsd = Number(
      (monthly.avoidedCostUsd + log.avoidedCostUsd).toFixed(6)
    );
    monthlyMap.set(isoMonth, monthly);

    const modelRow = modelMap.get(log.modelId) ?? {
      modelId: log.modelId,
      requests: 0,
      cacheHits: 0,
      inputTokens: 0,
      outputTokens: 0,
      tokensSaved: 0,
      actualCostUsd: 0,
      avoidedCostUsd: 0,
    };
    modelRow.requests += 1;
    if (isCacheHit) modelRow.cacheHits += 1;
    modelRow.inputTokens += log.actualInputTokens;
    modelRow.outputTokens += log.actualOutputTokens;
    modelRow.tokensSaved += rowSaved;
    modelRow.actualCostUsd = Number(
      (modelRow.actualCostUsd + log.actualCostUsd).toFixed(6)
    );
    modelRow.avoidedCostUsd = Number(
      (modelRow.avoidedCostUsd + log.avoidedCostUsd).toFixed(6)
    );
    modelMap.set(log.modelId, modelRow);
  }

  const totalRequests = logs.length;
  const cacheDenominator = upstreamRequests + cacheHitRequests;
  const cacheHitRatePercent =
    cacheDenominator > 0
      ? Number(((cacheHitRequests / cacheDenominator) * 100).toFixed(1))
      : 0;

  const totalTokensSaved =
    tokensSavedOptimizer + tokensSavedContext + tokensSavedCache;

  const baselineComparable = baselineInputTokens + tokensSavedCache;
  const optimizationReductionPercent =
    baselineComparable > 0
      ? Number(
          (
            ((tokensSavedOptimizer + tokensSavedContext + tokensSavedCache) /
              (baselineInputTokens +
                servedOutputTokens +
                tokensSavedOptimizer +
                tokensSavedContext)) *
            100
          ).toFixed(1)
        )
      : 0;

  return {
    range,
    summary: {
      totalRequests,
      upstreamRequests,
      cacheHitRequests,
      quotaBlockedRequests,
      cacheHitRatePercent,
      totalInputTokens,
      totalOutputTokens,
      servedOutputTokens,
      baselineInputTokens,
      tokensSavedOptimizer,
      tokensSavedContext,
      tokensSavedCache,
      totalTokensSaved,
      optimizationReductionPercent: Math.min(100, Math.max(0, optimizationReductionPercent)),
      estimatedApiCostUsd: Number(estimatedApiCostUsd.toFixed(6)),
      avoidedCostUsd: Number(avoidedCostUsd.toFixed(6)),
      averageLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
    },
    dailySeries: Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    monthlySeries: Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    ),
    modelBreakdown: Array.from(modelMap.values()).sort(
      (a, b) => b.requests - a.requests
    ),
  };
}

export async function getAnalyticsDashboardData(range: AnalyticsRange = "30d") {
  const days = rangeToDays(range);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [rows, providers] = await Promise.all([
    prisma.requestLog.findMany({
      where: { createdAt: { gte: since } },
      include: { provider: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    listProvidersWithQuota(),
  ]);

  const records: AnalyticsLogRecord[] = rows.map((r) => ({
    id: r.id,
    providerId: r.providerId,
    providerName: r.provider.name,
    modelId: r.modelId,
    status: r.status,
    baselineInputTokens: r.baselineInputTokens,
    actualInputTokens: r.actualInputTokens,
    actualOutputTokens: r.actualOutputTokens,
    servedOutputTokens: r.servedOutputTokens,
    tokensSavedOptimizer: r.tokensSavedOptimizer,
    tokensSavedContext: r.tokensSavedContext,
    tokensSavedCache: r.tokensSavedCache,
    actualCostUsd: Number(r.actualCostUsd),
    avoidedCostUsd: Number(r.avoidedCostUsd),
    latencyMs: r.latencyMs,
    createdAt: r.createdAt,
  }));

  const analytics = computeAnalyticsFromLogs(records, range);

  return {
    analytics,
    providers,
  };
}
