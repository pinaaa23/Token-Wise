import { describe, expect, it } from "vitest";
import {
  computeAnalyticsFromLogs,
  type AnalyticsLogRecord,
} from "@/services/analytics/analytics-service";

describe("Analytics aggregation engine", () => {
  it("returns zeroed metrics cleanly when no logs exist", () => {
    const snapshot = computeAnalyticsFromLogs([], "30d");

    expect(snapshot.summary.totalRequests).toBe(0);
    expect(snapshot.summary.cacheHitRatePercent).toBe(0);
    expect(snapshot.summary.estimatedApiCostUsd).toBe(0);
    expect(snapshot.summary.totalTokensSaved).toBe(0);
    expect(snapshot.dailySeries).toEqual([]);
  });

  it("accurately aggregates upstream, cache hits, savings, and costs", () => {
    const logs: AnalyticsLogRecord[] = [
      {
        id: "1",
        providerId: "p1",
        providerName: "Claude",
        modelId: "claude-sonnet-4-20250514",
        status: "api_success",
        baselineInputTokens: 1200,
        actualInputTokens: 1000,
        actualOutputTokens: 400,
        servedOutputTokens: 400,
        tokensSavedOptimizer: 150,
        tokensSavedContext: 50,
        tokensSavedCache: 0,
        actualCostUsd: 0.009,
        avoidedCostUsd: 0.0006,
        latencyMs: 820,
        createdAt: new Date("2026-12-08T10:00:00Z"),
      },
      {
        id: "2",
        providerId: "p1",
        providerName: "Claude",
        modelId: "claude-sonnet-4-20250514",
        status: "cache_hit",
        baselineInputTokens: 1000,
        actualInputTokens: 0,
        actualOutputTokens: 0,
        servedOutputTokens: 400,
        tokensSavedOptimizer: 0,
        tokensSavedContext: 0,
        tokensSavedCache: 1400,
        actualCostUsd: 0,
        avoidedCostUsd: 0.009,
        latencyMs: 4,
        createdAt: new Date("2026-12-08T11:00:00Z"),
      },
    ];

    const snapshot = computeAnalyticsFromLogs(logs, "30d");

    expect(snapshot.summary.totalRequests).toBe(2);
    expect(snapshot.summary.upstreamRequests).toBe(1);
    expect(snapshot.summary.cacheHitRequests).toBe(1);
    expect(snapshot.summary.cacheHitRatePercent).toBe(50);
    expect(snapshot.summary.totalInputTokens).toBe(1000);
    expect(snapshot.summary.servedOutputTokens).toBe(800);
    expect(snapshot.summary.totalTokensSaved).toBe(1600);
    expect(snapshot.summary.estimatedApiCostUsd).toBe(0.009);
    expect(snapshot.summary.avoidedCostUsd).toBe(0.0096);
    expect(snapshot.dailySeries).toHaveLength(1);
    expect(snapshot.monthlySeries).toHaveLength(1);
    expect(snapshot.modelBreakdown).toHaveLength(1);
  });
});
