"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Clock,
  Cpu,
  Database,
  DollarSign,
  KeyRound,
  RefreshCw,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  BeforeAfterComparison,
  TokenTimelineChart,
} from "@/components/charts/AnalyticsCharts";
import { Badge } from "@/components/ui/Badge";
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
import type { SafeProviderView } from "@/types";

export function DashboardConsole() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [providers, setProviders] = useState<SafeProviderView[]>([]);
  const [loading, setLoading] = useState(true);

  async function refresh(targetRange = range) {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?range=${targetRange}`);
      const json = await res.json();
      if (json.ok) {
        setAnalytics(json.data.analytics);
        setProviders(json.data.providers);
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
        if (!active || !json.ok) return;
        setAnalytics(json.data.analytics);
        setProviders(json.data.providers);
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
      {/* Range & Refresh Bar */}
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
              {r.toUpperCase()}
            </button>
          ))}
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => refresh()}
          disabled={loading}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span>Refresh Telemetry</span>
        </Button>
      </div>

      {/* 6 Core Dashboard KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="API Requests"
          value={formatNumber(s?.totalRequests ?? 0)}
          hint={`${formatNumber(s?.upstreamRequests ?? 0)} upstream · ${formatNumber(s?.cacheHitRequests ?? 0)} cached`}
          icon={Activity}
        />
        <StatCard
          label="Input Tokens"
          value={formatNumber(s?.totalInputTokens ?? 0)}
          hint="Actual upstream input"
          icon={Cpu}
        />
        <StatCard
          label="Output Tokens"
          value={formatNumber(s?.servedOutputTokens ?? 0)}
          hint={`${formatNumber(s?.totalOutputTokens ?? 0)} upstream billed`}
          icon={Zap}
        />
        <StatCard
          label="Estimated Cost"
          value={formatUsd(s?.estimatedApiCostUsd ?? 0)}
          badgeText={
            s && s.avoidedCostUsd > 0
              ? `Saved ${formatUsd(s.avoidedCostUsd)}`
              : undefined
          }
          badgeVariant="success"
          hint="Actual API spend"
          icon={DollarSign}
        />
        <StatCard
          label="Cache Hit Rate"
          value={formatPercent(s?.cacheHitRatePercent ?? 0)}
          badgeText={`${s?.cacheHitRequests ?? 0} hits`}
          badgeVariant={s && s.cacheHitRatePercent > 0 ? "success" : "neutral"}
          icon={Database}
        />
        <StatCard
          label="Tokens Saved"
          value={formatNumber(s?.totalTokensSaved ?? 0)}
          badgeText={
            s && s.optimizationReductionPercent > 0
              ? `-${s.optimizationReductionPercent}%`
              : "Actual data"
          }
          badgeVariant="info"
          icon={Sparkles}
        />
      </div>

      {/* Main Charts & Before-vs-After */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>API & Token Usage Over Time</CardTitle>
              <CardDescription>
                Penggunaan token aktual dibandingkan penghematan nyata per hari ({range}).
              </CardDescription>
            </div>
            <Badge variant="info">PostgreSQL Live</Badge>
          </CardHeader>
          <CardContent>
            {!analytics || analytics.dailySeries.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="Belum ada data request yang tercatat"
                description="Semua metrik Dashboard dihitung dari request aktual di PostgreSQL. Hubungkan provider di API Providers dan jalankan request pertama melalui AI Workbench."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href="/providers"
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Setup API Provider</span>
                    </Link>
                    <Link
                      href="/workbench"
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-700/80 bg-[#141c2b] px-4 text-xs font-medium text-slate-200 hover:bg-[#1a2436]"
                    >
                      <span>Buka AI Workbench</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                }
              />
            ) : (
              <TokenTimelineChart data={analytics.dailySeries} />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Before vs After Optimization</CardTitle>
              <CardDescription>
                Perbandingan input baseline terhadap token aktual yang terkirim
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

      {/* Rolling Window Quota Status across Configured Providers */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Rolling Window Request Quota Status</CardTitle>
            <CardDescription>
              Pemantauan sisa kuota request aktif (mis. 500 request / 5 jam) pada setiap provider
            </CardDescription>
          </div>
          <Link
            href="/providers"
            className="text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            Kelola Provider →
          </Link>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <div className="py-4 text-xs text-slate-400">
              Belum ada provider terkonfigurasi. Tambahkan provider untuk memantau rolling window quota.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {providers.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-slate-800/80 bg-[#080c14] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 text-blue-400" />
                      <span className="text-xs font-medium text-slate-200">
                        {p.name}
                      </span>
                    </div>
                    <Badge
                      variant={
                        p.quota.isExhausted
                          ? "danger"
                          : p.status === "connected"
                            ? "success"
                            : "neutral"
                      }
                    >
                      {p.quota.configured
                        ? `${p.quota.requestsUsed} / ${p.quota.windowRequestLimit} req`
                        : p.status}
                    </Badge>
                  </div>
                  {p.quota.configured && (
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          p.quota.isExhausted ? "bg-rose-500" : "bg-blue-500"
                        )}
                        style={{ width: `${p.quota.utilizationPercent ?? 0}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
