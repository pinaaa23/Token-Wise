"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Cpu,
  Database,
  DollarSign,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  BeforeAfterComparison,
  TokenTimelineChart,
} from "@/components/charts/AnalyticsCharts";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatCard } from "@/components/ui/StatCard";
import { cn, formatNumber, formatPercent, formatUsd } from "@/lib/utils";
import type {
  AnalyticsRange,
  AnalyticsSnapshot,
} from "@/services/analytics/analytics-service";

export function AnalyticsConsole() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?range=${range}`);
      const json = await res.json();
      if (json.ok) {
        setAnalytics(json.data.analytics);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch(`/api/analytics?range=${range}`)
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok) {
          setAnalytics(json.data.analytics);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [range]);

  const s = analytics?.summary;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0e1420] p-1">
          {(["7d", "30d", "90d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                range === r
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              Last {r.toUpperCase()}
            </button>
          ))}
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={refresh}
          disabled={loading}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Analytics KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Token Consumed"
          value={formatNumber((s?.totalInputTokens ?? 0) + (s?.totalOutputTokens ?? 0))}
          hint={`${formatNumber(s?.totalInputTokens ?? 0)} in · ${formatNumber(s?.totalOutputTokens ?? 0)} out`}
          icon={Cpu}
        />
        <StatCard
          label="Cached Requests"
          value={formatNumber(s?.cacheHitRequests ?? 0)}
          badgeText={formatPercent(s?.cacheHitRatePercent ?? 0)}
          badgeVariant="success"
          hint={`Dari ${formatNumber(s?.totalRequests ?? 0)} total request`}
          icon={Database}
        />
        <StatCard
          label="Total Tokens Saved"
          value={formatNumber(s?.totalTokensSaved ?? 0)}
          hint="Cache + Optimizer + Context Manager"
          icon={Sparkles}
        />
        <StatCard
          label="Net Cost vs Avoided"
          value={formatUsd(s?.estimatedApiCostUsd ?? 0)}
          badgeText={`Avoided ${formatUsd(s?.avoidedCostUsd ?? 0)}`}
          badgeVariant="info"
          icon={DollarSign}
        />
      </div>

      {/* Daily Timeline & Efficiency Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Daily Token Consumption & Savings</CardTitle>
              <CardDescription>
                Statistik harian token aktual versus token yang berhasil dihemat
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!analytics || analytics.dailySeries.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="Belum ada histori analitik"
                description="Jalankan beberapa request AI agar grafik penggunaan harian dan bulanan terisi secara otomatis."
              />
            ) : (
              <TokenTimelineChart data={analytics.dailySeries} />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Optimization Breakdown</CardTitle>
              <CardDescription>
                Kontribusi penghematan per subsistem TokenWise
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <BeforeAfterComparison
              baselineInputTokens={s?.baselineInputTokens ?? 0}
              actualInputTokens={s?.totalInputTokens ?? 0}
              tokensSavedOptimizer={s?.tokensSavedOptimizer ?? 0}
              tokensSavedContext={s?.tokensSavedContext ?? 0}
              tokensSavedCache={s?.tokensSavedCache ?? 0}
              estimatedApiCostUsd={s?.estimatedApiCostUsd ?? 0}
              avoidedCostUsd={s?.avoidedCostUsd ?? 0}
            />
          </CardContent>
        </Card>
      </div>

      {/* Monthly Rollup & Per-Model Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Monthly Statistics</CardTitle>
              <CardDescription>Agregasi request, token, dan biaya bulanan</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!analytics || analytics.monthlySeries.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Belum ada data bulanan.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <th className="py-2">Bulan</th>
                    <th className="py-2">Req (Hits)</th>
                    <th className="py-2">Saved Tok</th>
                    <th className="py-2 text-right">Cost / Avoided</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {analytics.monthlySeries.map((m) => (
                    <tr key={m.month}>
                      <td className="py-2.5 text-slate-200">{m.month}</td>
                      <td className="py-2.5 text-slate-300">
                        {m.requests} ({m.cacheHits})
                      </td>
                      <td className="py-2.5 text-emerald-400">
                        +{formatNumber(m.tokensSaved)}
                      </td>
                      <td className="py-2.5 text-right text-slate-200">
                        {formatUsd(m.actualCostUsd)} /{" "}
                        <span className="text-emerald-400">
                          {formatUsd(m.avoidedCostUsd)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Model Breakdown</CardTitle>
              <CardDescription>Penggunaan token dan biaya per model AI</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!analytics || analytics.modelBreakdown.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Belum ada data per model.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <th className="py-2">Model</th>
                    <th className="py-2">Reqs</th>
                    <th className="py-2">Tokens</th>
                    <th className="py-2 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {analytics.modelBreakdown.map((m) => (
                    <tr key={m.modelId}>
                      <td className="max-w-[180px] truncate py-2.5 text-slate-200">
                        {m.modelId}
                      </td>
                      <td className="py-2.5 text-slate-300">
                        {m.requests} ({m.cacheHits} hit)
                      </td>
                      <td className="py-2.5 text-slate-300">
                        {formatNumber(m.inputTokens + m.outputTokens)}
                      </td>
                      <td className="py-2.5 text-right text-slate-200">
                        {formatUsd(m.actualCostUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
