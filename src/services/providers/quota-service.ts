import { prisma } from "@/lib/db";
import type { RollingWindowQuotaStatus } from "@/types";

export const UPSTREAM_QUOTA_STATUSES = [
  "api_success",
  "rate_limited",
  "error",
] as const;

/**
 * Compute rolling window request quota metrics from a list of upstream timestamps.
 * Cache hits and local quota_blocked records must NOT be passed into this list.
 */
export function computeRollingQuotaStatus(params: {
  upstreamTimestampsInWindow: Date[];
  windowRequestLimit: number | null;
  windowDurationSeconds: number | null;
  now?: Date;
}): RollingWindowQuotaStatus {
  const {
    upstreamTimestampsInWindow,
    windowRequestLimit,
    windowDurationSeconds,
    now = new Date(),
  } = params;

  if (!windowRequestLimit || !windowDurationSeconds) {
    return {
      configured: false,
      windowRequestLimit: null,
      windowDurationSeconds: null,
      requestsUsed: upstreamTimestampsInWindow.length,
      requestsRemaining: null,
      utilizationPercent: null,
      isExhausted: false,
      nextSlotRecoveryAt: null,
    };
  }

  const windowStartMs = now.getTime() - windowDurationSeconds * 1000;
  const activeTimestamps = upstreamTimestampsInWindow
    .filter((ts) => ts.getTime() >= windowStartMs && ts.getTime() <= now.getTime())
    .sort((a, b) => a.getTime() - b.getTime());

  const requestsUsed = activeTimestamps.length;
  const requestsRemaining = Math.max(0, windowRequestLimit - requestsUsed);
  const utilizationPercent = Number(
    Math.min(100, (requestsUsed / windowRequestLimit) * 100).toFixed(1)
  );
  const isExhausted = requestsUsed >= windowRequestLimit;

  let nextSlotRecoveryAt: string | null = null;
  if (activeTimestamps.length > 0) {
    const oldestInWindow = activeTimestamps[0];
    nextSlotRecoveryAt = new Date(
      oldestInWindow.getTime() + windowDurationSeconds * 1000
    ).toISOString();
  }

  return {
    configured: true,
    windowRequestLimit,
    windowDurationSeconds,
    requestsUsed,
    requestsRemaining,
    utilizationPercent,
    isExhausted,
    nextSlotRecoveryAt,
  };
}

/** Query PostgreSQL for actual upstream requests made within a provider's rolling window. */
export async function getProviderRollingQuota(params: {
  providerId: string;
  windowRequestLimit: number | null;
  windowDurationSeconds: number | null;
  now?: Date;
}): Promise<RollingWindowQuotaStatus> {
  const { providerId, windowRequestLimit, windowDurationSeconds, now = new Date() } = params;

  if (!windowRequestLimit || !windowDurationSeconds) {
    return computeRollingQuotaStatus({
      upstreamTimestampsInWindow: [],
      windowRequestLimit: null,
      windowDurationSeconds: null,
      now,
    });
  }

  const windowStart = new Date(now.getTime() - windowDurationSeconds * 1000);
  const rows = await prisma.requestLog.findMany({
    where: {
      providerId,
      createdAt: { gte: windowStart },
      status: { in: [...UPSTREAM_QUOTA_STATUSES] },
    },
    select: { createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  return computeRollingQuotaStatus({
    upstreamTimestampsInWindow: rows.map((row) => row.createdAt),
    windowRequestLimit,
    windowDurationSeconds,
    now,
  });
}
