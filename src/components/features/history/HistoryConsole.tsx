"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  History,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn, formatUsd } from "@/lib/utils";
import type {
  RequestHistoryDetailView,
  RequestHistoryItemView,
} from "@/types";

const STATUS_BADGE: Record<
  RequestHistoryItemView["status"],
  { label: string; variant: BadgeVariant }
> = {
  api_success: { label: "API Success", variant: "info" },
  cache_hit: { label: "Cache Hit", variant: "success" },
  rate_limited: { label: "Rate Limited", variant: "warning" },
  quota_blocked: { label: "Quota Blocked", variant: "danger" },
  error: { label: "Error", variant: "danger" },
};

export function HistoryConsole() {
  const [items, setItems] = useState<RequestHistoryItemView[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedDetail, setSelectedDetail] =
    useState<RequestHistoryDetailView | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadHistory = useCallback(
    async (targetPage = page, targetStatus = statusFilter, targetSearch = searchQuery) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: "20",
          status: targetStatus,
        });
        if (targetSearch.trim()) {
          params.set("search", targetSearch.trim());
        }

        const res = await fetch(`/api/history?${params.toString()}`);
        const json = await res.json();
        if (json.ok) {
          setItems(json.data.items);
          setTotal(json.data.pagination.total);
          setTotalPages(json.data.pagination.totalPages);
        }
      } finally {
        setLoading(false);
      }
    },
    [page, statusFilter, searchQuery]
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "20",
      status: statusFilter,
    });
    if (searchQuery.trim()) {
      params.set("search", searchQuery.trim());
    }

    fetch(`/api/history?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (!active || !json.ok) return;
        setItems(json.data.items);
        setTotal(json.data.pagination.total);
        setTotalPages(json.data.pagination.totalPages);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, statusFilter, searchQuery]);

  async function inspectDetail(id: string) {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/history/${id}`);
      const json = await res.json();
      if (json.ok) {
        setSelectedDetail(json.data);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
              <input
                value={searchQuery}
                onChange={(e) => {
                  setPage(1);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Cari prompt, model, atau respons..."
                className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] pr-3 pl-8 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="h-9 rounded-lg border border-slate-700/80 bg-[#080c14] px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="api_success">API Success</option>
              <option value="cache_hit">Cache Hit</option>
              <option value="quota_blocked">Quota Blocked</option>
              <option value="rate_limited">Rate Limited</option>
              <option value="error">Error</option>
            </select>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-slate-400">
              {total} total records
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => loadHistory()}
              disabled={loading}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              <span>Refresh</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Layout: Table + Optional Detail Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className={selectedDetail ? "lg:col-span-7" : "lg:col-span-12"}>
          <CardHeader>
            <div>
              <CardTitle>Execution Audit Log</CardTitle>
              <CardDescription>
                Klik baris atau tombol inspect untuk melihat payload prompt dan respons lengkap.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Memuat riwayat request...
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={History}
                title="Belum ada riwayat request"
                description="Semua panggilan melalui AI Workbench dan endpoint /api/v1/messages akan tercatat lengkap di sini."
              />
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 pr-3 font-medium">Status</th>
                        <th className="px-3 py-2.5 font-medium">Prompt & Model</th>
                        <th className="px-3 py-2.5 font-medium">Tokens (In/Out)</th>
                        <th className="px-3 py-2.5 font-medium">Saved</th>
                        <th className="px-3 py-2.5 font-medium">Cost</th>
                        <th className="px-3 py-2.5 font-medium">Latency</th>
                        <th className="py-2.5 pl-3 text-right font-medium">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {items.map((item) => {
                        const badge = STATUS_BADGE[item.status];
                        const totalSaved =
                          item.tokensSavedCache +
                          item.tokensSavedOptimizer +
                          item.tokensSavedContext;

                        return (
                          <tr
                            key={item.id}
                            onClick={() => inspectDetail(item.id)}
                            className={cn(
                              "cursor-pointer transition-colors hover:bg-slate-800/30",
                              selectedDetail?.id === item.id && "bg-blue-500/5"
                            )}
                          >
                            <td className="py-3 pr-3 align-top">
                              <Badge variant={badge.variant}>{badge.label}</Badge>
                              <div className="mt-1 font-mono text-[10px] text-slate-500">
                                {new Date(item.createdAt).toLocaleTimeString()}
                              </div>
                            </td>
                            <td className="max-w-xs px-3 py-3 align-top">
                              <div className="truncate font-medium text-slate-200">
                                {item.rawPromptPreview || "(Empty)"}
                              </div>
                              <div className="mt-1 font-mono text-[11px] text-slate-500">
                                {item.providerName} · {item.modelId}
                              </div>
                            </td>
                            <td className="px-3 py-3 align-top font-mono tabular-nums text-slate-300">
                              {item.actualInputTokens} / {item.servedOutputTokens}
                            </td>
                            <td className="px-3 py-3 align-top font-mono tabular-nums text-emerald-400">
                              {totalSaved > 0 ? `+${totalSaved}` : "0"}
                            </td>
                            <td className="px-3 py-3 align-top font-mono tabular-nums text-slate-200">
                              {item.status === "cache_hit" ? (
                                <span className="text-emerald-400">
                                  $0 (saved {formatUsd(item.avoidedCostUsd)})
                                </span>
                              ) : (
                                formatUsd(item.actualCostUsd)
                              )}
                            </td>
                            <td className="px-3 py-3 align-top font-mono tabular-nums text-slate-400">
                              {item.latencyMs}ms
                            </td>
                            <td className="py-3 pl-3 text-right align-top">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  inspectDetail(item.id);
                                }}
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Detail Inspector */}
        {selectedDetail && (
          <Card className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Request Detail Inspector</CardTitle>
                <CardDescription className="font-mono">
                  {selectedDetail.id}
                </CardDescription>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedDetail(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingDetail ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Memuat detail...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-slate-800 bg-[#080c14] p-2.5">
                      <div className="text-[11px] text-slate-500">Source & Status</div>
                      <div className="mt-1 font-mono text-slate-200">
                        {selectedDetail.requestSource} · {selectedDetail.status}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#080c14] p-2.5">
                      <div className="text-[11px] text-slate-500">Cache Reason</div>
                      <div className="mt-1 font-mono text-slate-200">
                        {selectedDetail.cacheBypassReason ?? "cache_hit"}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Request Payload
                    </div>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#080c14] p-3 font-mono text-[11px] text-slate-300">
                      {JSON.stringify(selectedDetail.finalRequestPayload, null, 2)}
                    </pre>
                  </div>

                  <div>
                    <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Response Output
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-[#080c14] p-3 font-mono text-[11px] text-slate-200">
                      {selectedDetail.responseText ??
                        selectedDetail.errorMessage ??
                        "(No output)"}
                    </pre>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
