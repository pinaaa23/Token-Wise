"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  DollarSign,
  Eraser,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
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
import { cn, formatNumber, formatUsd } from "@/lib/utils";
import type { CacheEntryView, CacheSettingsView } from "@/types";

interface CacheOverviewPayload {
  settings: CacheSettingsView;
  summary: {
    totalEntries: number;
    activeEntries: number;
    expiredEntries: number;
    totalHits: number;
    totalAvoidedCostUsd: number;
  };
  entries: CacheEntryView[];
}

export function CacheConsole() {
  const [data, setData] = useState<CacheOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [clearing, setClearing] = useState(false);

  // Local settings form state
  const [cacheEnabled, setCacheEnabled] = useState(true);
  const [ttlSeconds, setTtlSeconds] = useState("3600");
  const [maxTemp, setMaxTemp] = useState("0.3");
  const [bypassRealtime, setBypassRealtime] = useState(true);
  const [customPatternsText, setCustomPatternsText] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const syncFormFromSettings = useCallback((s: CacheSettingsView) => {
    setCacheEnabled(s.cacheEnabled);
    setTtlSeconds(String(s.defaultTtlSeconds));
    setMaxTemp(String(s.maxCacheTemperature));
    setBypassRealtime(s.bypassRealtimeKeywords);
    setCustomPatternsText(s.customBypassPatterns.join(", "));
  }, []);

  const refreshCache = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/cache");
      const json = await res.json();
      if (json.ok) {
        setData(json.data);
        syncFormFromSettings(json.data.settings);
      } else {
        setFeedback({
          type: "error",
          message: json.error?.message ?? "Gagal memuat data cache",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menghubungi server API cache.",
      });
    } finally {
      setLoading(false);
    }
  }, [syncFormFromSettings]);

  useEffect(() => {
    let active = true;
    fetch("/api/cache")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.ok) {
          setData(json.data);
          syncFormFromSettings(json.data.settings);
        } else {
          setFeedback({
            type: "error",
            message: json.error?.message ?? "Gagal memuat data cache",
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setFeedback({
          type: "error",
          message: "Gagal menghubungi server API cache.",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [syncFormFromSettings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);

    const patterns = customPatternsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch("/api/cache/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          cacheEnabled,
          defaultTtlSeconds: Number(ttlSeconds),
          maxCacheTemperature: Number(maxTemp),
          bypassRealtimeKeywords: bypassRealtime,
          customBypassPatterns: patterns,
        }),
      });
      const json = await res.json();

      if (!json.ok) {
        setFeedback({
          type: "error",
          message: json.error?.message ?? "Gagal menyimpan pengaturan cache",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: "Pengaturan Intelligent Cache berhasil diperbarui.",
      });
      await refreshCache();
    } catch {
      setFeedback({
        type: "error",
        message: "Kesalahan jaringan saat menyimpan pengaturan cache.",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleClearCache(scope: "all" | "expired") {
    setClearing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cache?scope=${scope}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.ok) {
        setFeedback({
          type: "success",
          message:
            scope === "all"
              ? `Seluruh cache dibersihkan (${json.data.removedCount} entri dihapus).`
              : `Entri kedaluwarsa dibersihkan (${json.data.removedCount} entri dihapus).`,
        });
        await refreshCache();
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal membersihkan cache.",
      });
    } finally {
      setClearing(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    try {
      const res = await fetch(`/api/cache/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.ok) {
        await refreshCache();
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menghapus entri cache.",
      });
    }
  }

  const summary = data?.summary;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Cache Entries"
          value={formatNumber(summary?.activeEntries ?? 0)}
          hint={`${formatNumber(summary?.expiredEntries ?? 0)} expired entries`}
          icon={Database}
        />
        <StatCard
          label="Total Cache Hits"
          value={formatNumber(summary?.totalHits ?? 0)}
          badgeText="0 upstream req"
          badgeVariant="success"
          hint="Setiap hit menghemat 1 kuota request"
          icon={Zap}
        />
        <StatCard
          label="Avoided Cost"
          value={formatUsd(summary?.totalAvoidedCostUsd ?? 0)}
          hint="Biaya API yang tidak perlu dibayar"
          icon={DollarSign}
        />
        <StatCard
          label="Cache Status"
          value={cacheEnabled ? "Enabled" : "Paused"}
          badgeText={`TTL ${ttlSeconds}s`}
          badgeVariant={cacheEnabled ? "info" : "warning"}
          hint={`Max temp ${maxTemp}`}
          icon={ShieldCheck}
        />
      </div>

      {feedback && (
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs",
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Cache Policy Configuration */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Cache Expiration & Bypass Policy</CardTitle>
            <CardDescription>
              Request real-time atau temperature tinggi otomatis melewati cache agar tidak menghasilkan respons kedaluwarsa.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleClearCache("expired")}
              disabled={clearing || loading}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Clear Expired</span>
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => handleClearCache("all")}
              disabled={clearing || loading}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All Cache</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSaveSettings}
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4"
          >
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Enable Request Cache
                </div>
                <div className="text-[11px] text-slate-500">
                  Aktifkan lookup otomatis
                </div>
              </div>
              <input
                type="checkbox"
                checked={cacheEnabled}
                onChange={(e) => setCacheEnabled(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2.5">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Bypass Real-Time Intent
                </div>
                <div className="text-[11px] text-slate-500">
                  Lewati kata: hari ini, latest, live
                </div>
              </div>
              <input
                type="checkbox"
                checked={bypassRealtime}
                onChange={(e) => setBypassRealtime(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Default TTL (Detik)
              </label>
              <input
                type="number"
                min={10}
                max={604800}
                value={ttlSeconds}
                onChange={(e) => setTtlSeconds(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Max Cacheable Temperature
              </label>
              <input
                type="number"
                step="0.05"
                min={0}
                max={1}
                value={maxTemp}
                onChange={(e) => setMaxTemp(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Custom Bypass Keywords (pisahkan dengan koma)
              </label>
              <input
                value={customPatternsText}
                onChange={(e) => setCustomPatternsText(e.target.value)}
                placeholder="contoh: harga emas, status server, live db"
                className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-end justify-end">
              <Button type="submit" disabled={savingSettings} className="w-full">
                <Save className="h-3.5 w-3.5" />
                <span>{savingSettings ? "Menyimpan..." : "Simpan Kebijakan"}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Cache Entries List */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Cached Request Entries</CardTitle>
            <CardDescription>
              Diidentifikasi secara unik berdasarkan hash SHA-256 prompt, model, parameter, dan konteks.
            </CardDescription>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={refreshCache}
            disabled={loading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Memuat entri cache...
            </div>
          ) : !data || data.entries.length === 0 ? (
            <EmptyState
              icon={Database}
              title="Cache masih kosong"
              description="Jalankan request melalui AI Workbench atau endpoint /api/v1/messages dengan temperature rendah (≤ max temperature) untuk mulai menyimpan respons ke cache."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Prompt & Model</th>
                    <th className="px-3 py-2.5 font-medium">Tokens</th>
                    <th className="px-3 py-2.5 font-medium">Hits</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Expires</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-800/20">
                      <td className="max-w-md py-3 pr-4">
                        <div className="truncate font-medium text-slate-200">
                          {entry.promptPreview || "(No preview)"}
                        </div>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-500">
                          <span>{entry.providerName}</span>
                          <span>·</span>
                          <span>{entry.modelId}</span>
                          <span>·</span>
                          <span>{entry.cacheKey.slice(0, 12)}…</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-300">
                        {entry.inputTokens} in / {entry.outputTokens} out
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-emerald-400">
                        {entry.hitCount}x
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={entry.isExpired ? "warning" : "success"}>
                          {entry.isExpired ? "Expired" : "Valid"}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                        {new Date(entry.expiresAt).toLocaleString()}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteEntry(entry.id)}
                          title="Hapus entri cache"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
