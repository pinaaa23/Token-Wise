"use client";

import { formatNumber, formatUsd } from "@/lib/utils";
import type { DailyAnalyticsPoint } from "@/services/analytics/analytics-service";

export function TokenTimelineChart({ data }: { data: DailyAnalyticsPoint[] }) {
  if (data.length === 0) {
    return null;
  }

  const maxTokens = Math.max(
    1,
    ...data.map((d) => Math.max(d.baselineTokens, d.actualTokens + d.tokensSaved))
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
          <span>Actual Tokens Sent/Generated</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          <span>Tokens Saved (Cache + Optimizer + Context)</span>
        </div>
      </div>

      <div className="flex h-52 items-end gap-2 overflow-x-auto rounded-lg border border-slate-800/80 bg-[#080c14] px-4 pt-6 pb-3">
        {data.map((point) => {
          const actualPct = Math.max(
            point.actualTokens > 0 ? 4 : 0,
            Math.round((point.actualTokens / maxTokens) * 100)
          );
          const savedPct = Math.max(
            point.tokensSaved > 0 ? 4 : 0,
            Math.round((point.tokensSaved / maxTokens) * 100)
          );

          return (
            <div
              key={point.date}
              className="group relative flex min-w-[38px] flex-1 flex-col items-center gap-1.5"
            >
              <div className="flex h-36 w-full items-end justify-center gap-1">
                <div
                  title={`${point.date} Actual: ${formatNumber(point.actualTokens)} tokens`}
                  className="w-3 rounded-t-sm bg-blue-500/90 transition-all group-hover:bg-blue-400"
                  style={{ height: `${actualPct}%` }}
                />
                <div
                  title={`${point.date} Saved: ${formatNumber(point.tokensSaved)} tokens`}
                  className="w-3 rounded-t-sm bg-emerald-500/90 transition-all group-hover:bg-emerald-400"
                  style={{ height: `${savedPct}%` }}
                />
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                {point.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BeforeAfterComparison({
  baselineInputTokens,
  actualInputTokens,
  tokensSavedOptimizer,
  tokensSavedContext,
  tokensSavedCache,
  estimatedApiCostUsd,
  avoidedCostUsd,
}: {
  baselineInputTokens: number;
  actualInputTokens: number;
  tokensSavedOptimizer: number;
  tokensSavedContext: number;
  tokensSavedCache: number;
  estimatedApiCostUsd: number;
  avoidedCostUsd: number;
}) {
  const maxVal = Math.max(1, baselineInputTokens, actualInputTokens);
  const beforePct = Math.round((baselineInputTokens / maxVal) * 100);
  const afterPct = Math.round((actualInputTokens / maxVal) * 100);

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-slate-800/80 bg-[#080c14] p-4">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-slate-400">Baseline Input (Before Optimization)</span>
            <span className="font-mono font-medium text-slate-200 tabular-nums">
              {formatNumber(baselineInputTokens)} tok
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-slate-500"
              style={{ width: `${beforePct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-slate-300">Actual Upstream Input (After TokenWise)</span>
            <span className="font-mono font-medium text-blue-400 tabular-nums">
              {formatNumber(actualInputTokens)} tok
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-500"
              style={{ width: `${afterPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="text-[11px] text-slate-500">Cache Savings</div>
          <div className="mt-1 font-mono font-semibold text-emerald-400 tabular-nums">
            {formatNumber(tokensSavedCache)} tok
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="text-[11px] text-slate-500">Optimizer + Context</div>
          <div className="mt-1 font-mono font-semibold text-blue-400 tabular-nums">
            {formatNumber(tokensSavedOptimizer + tokensSavedContext)} tok
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="text-[11px] text-slate-500">Actual API Spend</div>
          <div className="mt-1 font-mono font-semibold text-slate-100 tabular-nums">
            {formatUsd(estimatedApiCostUsd)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="text-[11px] text-slate-500">Avoided Cost</div>
          <div className="mt-1 font-mono font-semibold text-emerald-400 tabular-nums">
            {formatUsd(avoidedCostUsd)}
          </div>
        </div>
      </div>
    </div>
  );
}
