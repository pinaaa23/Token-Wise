"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ShieldCheck,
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
import { StatCard } from "@/components/ui/StatCard";
import { formatUsd } from "@/lib/utils";
import type { PromptAnalysisResult } from "@/services/optimizer/optimizer-service";

const SAMPLE_VERBOSE_PROMPT = `Could you please kindly help me to review the TypeScript function below and explain potential edge cases?

In order to achieve this, please make sure that you follow these instructions:
- You must return strictly valid JSON output matching the schema.
- Explain edge cases clearly.
- Explain edge cases clearly.
- Never omit null or boundary checks.

Thank you very much in advance!`;

export function OptimizerConsole() {
  const [prompt, setPrompt] = useState(SAMPLE_VERBOSE_PROMPT);
  const [modelId, setModelId] = useState("claude-sonnet-4-20250514");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<PromptAnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/providers/models")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && Array.isArray(json.data) && json.data.length > 0) {
          setModelId(json.data[0].modelId);
        }
      })
      .catch(() => {});
  }, []);

  async function runAnalysis(persist = false) {
    if (!prompt.trim()) return;
    setAnalyzing(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/optimizer/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt,
          modelId,
          persist,
          userAccepted: persist,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setErrorMsg(json.error?.message ?? "Gagal menganalisis prompt");
        return;
      }
      setResult(json.data);
    } catch {
      setErrorMsg("Gagal menghubungi API Smart Prompt Optimizer.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleCopyOptimized() {
    if (!result) return;
    await navigator.clipboard.writeText(result.optimizedPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top KPI Summary when analysis exists */}
      {result && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Original Tokens"
            value={String(result.originalTokens)}
            hint="Estimasi lokal sebelum optimasi"
          />
          <StatCard
            label="Optimized Tokens"
            value={String(result.optimizedTokens)}
            badgeText={`-${result.reductionPercent}%`}
            badgeVariant={result.tokensSaved > 0 ? "success" : "neutral"}
          />
          <StatCard
            label="Tokens Saved"
            value={String(result.tokensSaved)}
            badgeText={result.tokenCountSource}
            badgeVariant="info"
            icon={Sparkles}
          />
          <StatCard
            label="Est. Input Cost Saved"
            value={formatUsd(result.estimatedSavingsUsd)}
            hint={`Berdasarkan tarif ${modelId}`}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Prompt */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Original Prompt Input</CardTitle>
              <CardDescription>
                Instruksi wajib, keyword constraint, dan blok kode dilindungi dari pemangkasan agresif.
              </CardDescription>
            </div>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="h-8 rounded-lg border border-slate-700/80 bg-[#080c14] px-2.5 font-mono text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="claude-sonnet-4-20250514">claude-sonnet-4</option>
              <option value="claude-opus-4-1-20250805">claude-opus-4.1</option>
              <option value="claude-3-7-sonnet-20250219">claude-3.7-sonnet</option>
              <option value="claude-3-5-haiku-20241022">claude-3.5-haiku</option>
            </select>
          </CardHeader>
          <CardContent className="space-y-4">
            <textarea
              rows={13}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tempelkan prompt Anda di sini..."
              className="w-full rounded-lg border border-slate-700/80 bg-[#080c14] p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-blue-500 focus:outline-none"
            />

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPrompt(SAMPLE_VERBOSE_PROMPT)}
              >
                Load Sample Prompt
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => runAnalysis(false)}
                  disabled={analyzing || !prompt.trim()}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>{analyzing ? "Analyzing..." : "Preview Optimization"}</span>
                </Button>
                <Button
                  size="sm"
                  onClick={() => runAnalysis(true)}
                  disabled={analyzing || !prompt.trim()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Optimize & Log</span>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right: Optimized Output & Diff */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Optimization Diff & Safeguards</CardTitle>
              <CardDescription>
                Bandingkan prompt asli dan hasil optimasi sebelum digunakan.
              </CardDescription>
            </div>
            {result && (
              <Button variant="secondary" size="sm" onClick={handleCopyOptimized}>
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? "Copied" : "Copy Optimized"}</span>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {!result ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#080c14] px-6 py-16 text-center text-xs text-slate-400">
                Klik <strong>Preview Optimization</strong> untuk menganalisis instruksi berulang dan filler tanpa mengeluarkan token API.
              </div>
            ) : (
              <>
                <DiffViewer lines={result.diff} />

                <div className="space-y-2 rounded-lg border border-slate-800 bg-[#080c14] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Applied Optimization Rules
                  </div>
                  {result.appliedRules.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Prompt sudah ringkas — tidak ada pemangkasan tambahan yang aman diterapkan.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {result.appliedRules.map((rule) => (
                        <Badge key={rule.ruleId} variant="info">
                          {rule.label} ({rule.occurrences}x)
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Intent Preservation Checks</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    {result.preservedSafetyChecks.map((check) => (
                      <li key={check}>• {check}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
