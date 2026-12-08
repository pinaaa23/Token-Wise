"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Cpu,
  KeyRound,
  Layers,
  Send,
  ShieldAlert,
  Sparkles,
  Wand2,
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
import { DiffViewer } from "@/components/ui/DiffViewer";
import { EmptyState } from "@/components/ui/EmptyState";
import { estimateTextTokens } from "@/lib/tokenizer";
import { formatUsd } from "@/lib/utils";
import type { PromptAnalysisResult } from "@/services/optimizer/optimizer-service";
import type { GatewayExecuteResult, SafeProviderView } from "@/types";

interface ConversationOption {
  id: string;
  title: string;
  activeTokens: number;
  activeMessageCount: number;
  systemPrompt: string | null;
}

export function WorkbenchConsole() {
  const [providers, setProviders] = useState<SafeProviderView[]>([]);
  const [threads, setThreads] = useState<ConversationOption[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");
  const [selectedThreadId, setSelectedThreadId] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const [systemPrompt, setSystemPrompt] = useState<string>(
    "You are a concise, accurate software engineering assistant."
  );
  const [userPrompt, setUserPrompt] = useState<string>("");
  const [maxTokens, setMaxTokens] = useState<number>(1024);
  const [temperature, setTemperature] = useState<number>(0.2);
  const [forceFresh, setForceFresh] = useState<boolean>(false);

  // Integrated Smart Prompt Optimizer state
  const [optimizing, setOptimizing] = useState(false);
  const [optPreview, setOptPreview] = useState<PromptAnalysisResult | null>(null);
  const [appliedOpt, setAppliedOpt] = useState<{
    optimizationId: string | null;
    tokensSaved: number;
    baselineTokens: number;
  } | null>(null);

  const [loadingProviders, setLoadingProviders] = useState(true);
  const [executing, setExecuting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GatewayExecuteResult | null>(null);

  async function refreshProviders() {
    setLoadingProviders(true);
    try {
      const [provRes, ctxRes] = await Promise.all([
        fetch("/api/providers"),
        fetch("/api/context"),
      ]);
      const provJson = await provRes.json();
      const ctxJson = await ctxRes.json();
      if (provJson.ok) {
        const list = provJson.data as SafeProviderView[];
        setProviders(list);
        if (!selectedProviderId && list.length > 0) {
          const active = list.find((p) => p.isActive) ?? list[0];
          setSelectedProviderId(active.id);
          setModel(active.defaultModel);
        }
      }
      if (ctxJson.ok) {
        setThreads(ctxJson.data);
      }
    } finally {
      setLoadingProviders(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/providers"), fetch("/api/context")])
      .then(async ([provRes, ctxRes]) => {
        const [provJson, ctxJson] = await Promise.all([
          provRes.json(),
          ctxRes.json(),
        ]);
        if (!active) return;
        if (provJson.ok) {
          const list = provJson.data as SafeProviderView[];
          setProviders(list);
          if (list.length > 0) {
            const preferred = list.find((p) => p.isActive) ?? list[0];
            setSelectedProviderId(preferred.id);
            setModel(preferred.defaultModel);
          }
        }
        if (ctxJson.ok) {
          setThreads(ctxJson.data);
        }
      })
      .finally(() => {
        if (active) setLoadingProviders(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) ?? null,
    [providers, selectedProviderId]
  );

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  const estimatedInputTokens = useMemo(
    () =>
      estimateTextTokens(systemPrompt) +
      estimateTextTokens(userPrompt) +
      (selectedThread?.activeTokens ?? 0) +
      10,
    [systemPrompt, userPrompt, selectedThread]
  );

  async function handleOptimizePreview() {
    if (!userPrompt.trim()) return;
    setOptimizing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/optimizer/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt: userPrompt,
          modelId: model || undefined,
          persist: true,
          userAccepted: false,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setOptPreview(json.data);
      }
    } finally {
      setOptimizing(false);
    }
  }

  function handleApplyOptimization() {
    if (!optPreview) return;
    setUserPrompt(optPreview.optimizedPrompt);
    setAppliedOpt({
      optimizationId: optPreview.optimizationId,
      tokensSaved: optPreview.tokensSaved,
      baselineTokens: optPreview.originalTokens,
    });
    setOptPreview(null);
  }

  async function handleExecute(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProviderId || !userPrompt.trim()) return;

    setExecuting(true);
    setErrorMsg(null);
    setResult(null);

    try {
      const res = await fetch("/api/gateway/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          providerId: selectedProviderId,
          model: model.trim() || undefined,
          systemPrompt: systemPrompt.trim() || undefined,
          messages: [{ role: "user", content: userPrompt }],
          maxTokens,
          temperature,
          forceFresh,
          ...(selectedThreadId ? { conversationId: selectedThreadId } : {}),
          ...(appliedOpt
            ? {
                optimizationId: appliedOpt.optimizationId ?? undefined,
                tokensSavedOptimizer: appliedOpt.tokensSaved,
                baselineInputTokensOverride:
                  estimatedInputTokens + appliedOpt.tokensSaved,
              }
            : {}),
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        setErrorMsg(json.error?.message ?? "Request failed");
      } else {
        setResult(json.data);
        setAppliedOpt(null);
      }
      await refreshProviders();
    } catch {
      setErrorMsg("Gagal mengirim request ke gateway TokenWise.");
    } finally {
      setExecuting(false);
    }
  }

  if (!loadingProviders && providers.length === 0) {
    return (
      <div className="mx-auto max-w-4xl">
        <EmptyState
          icon={KeyRound}
          title="Tambahkan API Provider terlebih dahulu"
          description="AI Workbench membutuhkan minimal satu provider Anthropic atau Anthropic-compatible yang aktif sebelum dapat mengeksekusi request."
          action={
            <Link
              href="/providers"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Buka API Providers</span>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Request Composer */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <div>
            <CardTitle>Request Gateway Composer</CardTitle>
            <CardDescription>
              Pipeline terpadu: Context Thread → Smart Prompt Optimizer → Intelligent Cache → Provider API.
            </CardDescription>
          </div>
          {selectedProvider?.quota.configured && (
            <Badge
              variant={
                selectedProvider.quota.isExhausted
                  ? "danger"
                  : (selectedProvider.quota.utilizationPercent ?? 0) >= 80
                    ? "warning"
                    : "info"
              }
            >
              <Clock className="h-3 w-3" />
              <span>
                {selectedProvider.quota.requestsRemaining} /{" "}
                {selectedProvider.quota.windowRequestLimit} req left
              </span>
            </Badge>
          )}
        </CardHeader>

        <CardContent>
          <form onSubmit={handleExecute} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Provider
                </label>
                <select
                  value={selectedProviderId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedProviderId(nextId);
                    const found = providers.find((p) => p.id === nextId);
                    if (found) setModel(found.defaultModel);
                  }}
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.isActive ? p.status : "paused"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Model
                </label>
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="claude-sonnet-4-20250514"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Context Thread
                </label>
                <select
                  value={selectedThreadId}
                  onChange={(e) => setSelectedThreadId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Stateless (tanpa thread)</option>
                  {threads.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.activeTokens} tok)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedThread && (
              <div className="flex items-center justify-between rounded-lg border border-blue-500/20 bg-blue-500/5 px-3 py-2 text-xs text-blue-300">
                <span className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5" />
                  <span>
                    Thread aktif: <strong>{selectedThread.title}</strong> (
                    {selectedThread.activeMessageCount} pesan ·{" "}
                    {selectedThread.activeTokens} tok)
                  </span>
                </span>
                <Link href="/context" className="underline hover:text-blue-200">
                  Kelola
                </Link>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                System Prompt
              </label>
              <textarea
                rows={2}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-700/80 bg-[#080c14] p-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300">
                  User Prompt
                </label>
                <div className="flex items-center gap-3">
                  {appliedOpt && (
                    <Badge variant="success">
                      Optimized (-{appliedOpt.tokensSaved} tok)
                    </Badge>
                  )}
                  <span className="font-mono text-[11px] text-slate-400">
                    Est. input: ~{estimatedInputTokens} tok (estimated_local)
                  </span>
                </div>
              </div>
              <textarea
                rows={6}
                required
                value={userPrompt}
                onChange={(e) => {
                  setUserPrompt(e.target.value);
                  setAppliedOpt(null);
                  setOptPreview(null);
                }}
                placeholder="Masukkan prompt yang ingin dioptimalkan dan dijalankan..."
                className="w-full rounded-lg border border-slate-700/80 bg-[#080c14] p-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Inline Smart Prompt Optimizer Preview */}
            {optPreview && (
              <div className="space-y-3 rounded-xl border border-blue-500/30 bg-[#080c14] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      Preview Optimasi: {optPreview.originalTokens} →{" "}
                      {optPreview.optimizedTokens} token (-{optPreview.tokensSaved}{" "}
                      tok / {optPreview.reductionPercent}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setOptPreview(null)}
                    >
                      Tutup
                    </Button>
                    <Button
                      size="sm"
                      disabled={optPreview.tokensSaved === 0}
                      onClick={handleApplyOptimization}
                    >
                      Apply Optimized
                    </Button>
                  </div>
                </div>
                <DiffViewer lines={optPreview.diff} className="max-h-48" />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Max Tokens
                </label>
                <input
                  type="number"
                  min={1}
                  max={64000}
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Temperature
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2 text-xs text-slate-300">
              <span>Force Fresh (lewati cache meskipun prompt identik)</span>
              <input
                type="checkbox"
                checked={forceFresh}
                onChange={(e) => setForceFresh(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleOptimizePreview}
                disabled={optimizing || !userPrompt.trim()}
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>{optimizing ? "Analyzing..." : "Optimize Prompt"}</span>
              </Button>

              <Button
                type="submit"
                disabled={
                  executing ||
                  !selectedProviderId ||
                  !userPrompt.trim() ||
                  (forceFresh && Boolean(selectedProvider?.quota.isExhausted))
                }
              >
                <Send className="h-3.5 w-3.5" />
                <span>{executing ? "Executing..." : "Execute Request"}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Right: Response & Telemetry */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <div>
            <CardTitle>Execution Result & Telemetry</CardTitle>
            <CardDescription>
              Token aktual, penghematan optimizer & cache, dan sisa kuota
            </CardDescription>
          </div>
          {result && (
            <Badge variant={result.status === "cache_hit" ? "success" : "info"}>
              {result.status === "cache_hit" ? "CACHE HIT" : result.status}
            </Badge>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!result && !errorMsg && (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#080c14] px-6 py-16 text-center">
              <Cpu className="h-6 w-6 text-slate-600" />
              <p className="mt-3 text-xs text-slate-400">
                Optimalkan prompt atau jalankan request di sebelah kiri untuk melihat hasil & telemetry aktual.
              </p>
            </div>
          )}

          {result && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                  <div className="text-[11px] text-slate-400">Input / Output</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {result.inputTokens} / {result.outputTokens}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                  <div className="text-[11px] text-slate-400">
                    Total Tokens Saved
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                    +
                    {result.tokensSavedCache +
                      result.tokensSavedOptimizer +
                      result.tokensSavedContext}{" "}
                    tok
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                  <div className="text-[11px] text-slate-400">Actual Cost</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {formatUsd(result.actualCostUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                  <div className="text-[11px] text-slate-400">
                    Avoided Cost & Latency
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    {formatUsd(result.avoidedCostUsd)} · {result.latencyMs}ms
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Response Output</span>
                  <span className="font-mono">{result.model}</span>
                </div>
                <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                  {result.responseText || "(Empty response)"}
                </pre>
              </div>
            </>
          )}

          {selectedProvider?.quota.isExhausted && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Kuota rolling window penuh ({selectedProvider.quota.requestsUsed}/
                {selectedProvider.quota.windowRequestLimit}). Request yang cacheable tetap dapat dilayani jika terjadi Cache Hit.
              </span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
