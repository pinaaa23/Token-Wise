"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Pencil,
  PlugZap,
  Plus,
  Power,
  RefreshCw,
  Shield,
  Trash2,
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
import { cn } from "@/lib/utils";
import type { SafeProviderView } from "@/types";

interface ModelOption {
  modelId: string;
  displayName: string;
}

interface ProviderFormState {
  name: string;
  providerType: "anthropic" | "anthropic_compatible";
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  apiVersion: string;
  windowRequestLimit: string;
  windowDurationHours: string;
  rpmLimit: string;
  tpmLimit: string;
}

const INITIAL_FORM: ProviderFormState = {
  name: "Claude Primary",
  providerType: "anthropic",
  baseUrl: "https://api.anthropic.com",
  apiKey: "",
  defaultModel: "claude-sonnet-4-20250514",
  apiVersion: "2023-06-01",
  windowRequestLimit: "500",
  windowDurationHours: "5",
  rpmLimit: "",
  tpmLimit: "",
};

function formatWindowDuration(seconds: number | null): string {
  if (!seconds) return "No window";
  if (seconds % 3600 === 0) return `${seconds / 3600}h window`;
  if (seconds % 60 === 0) return `${seconds / 60}m window`;
  return `${seconds}s window`;
}

export function ProvidersConsole() {
  const [providers, setProviders] = useState<SafeProviderView[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProviderFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const fetchProvidersAndModels = useCallback(async () => {
    const [providersRes, modelsRes] = await Promise.all([
      fetch("/api/providers"),
      fetch("/api/providers/models"),
    ]);
    const providersJson = await providersRes.json();
    const modelsJson = await modelsRes.json();
    return { providersJson, modelsJson };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { providersJson, modelsJson } = await fetchProvidersAndModels();

      if (providersJson.ok) {
        setProviders(providersJson.data);
      } else {
        setFeedback({
          type: "error",
          message: providersJson.error?.message ?? "Gagal memuat daftar provider",
        });
      }

      if (modelsJson.ok) {
        setModels(modelsJson.data);
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal terhubung ke server API. Pastikan PostgreSQL aktif.",
      });
    } finally {
      setLoading(false);
    }
  }, [fetchProvidersAndModels]);

  useEffect(() => {
    let active = true;
    fetchProvidersAndModels()
      .then(({ providersJson, modelsJson }) => {
        if (!active) return;
        if (providersJson.ok) {
          setProviders(providersJson.data);
        } else {
          setFeedback({
            type: "error",
            message: providersJson.error?.message ?? "Gagal memuat daftar provider",
          });
        }
        if (modelsJson.ok) {
          setModels(modelsJson.data);
        }
      })
      .catch(() => {
        if (!active) return;
        setFeedback({
          type: "error",
          message: "Gagal terhubung ke server API. Pastikan PostgreSQL aktif.",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchProvidersAndModels]);

  function openCreateForm() {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setShowForm(true);
    setFeedback(null);
  }

  function openEditForm(provider: SafeProviderView) {
    setEditingId(provider.id);
    setForm({
      name: provider.name,
      providerType: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: "",
      defaultModel: provider.defaultModel,
      apiVersion: provider.apiVersion,
      windowRequestLimit: provider.windowRequestLimit
        ? String(provider.windowRequestLimit)
        : "",
      windowDurationHours: provider.windowDurationSeconds
        ? String(Number((provider.windowDurationSeconds / 3600).toFixed(2)))
        : "",
      rpmLimit: provider.rpmLimit ? String(provider.rpmLimit) : "",
      tpmLimit: provider.tpmLimit ? String(provider.tpmLimit) : "",
    });
    setShowForm(true);
    setFeedback(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const windowReq = form.windowRequestLimit.trim()
      ? Number(form.windowRequestLimit)
      : null;
    const windowHours = form.windowDurationHours.trim()
      ? Number(form.windowDurationHours)
      : null;
    const windowDurationSeconds =
      windowHours && Number.isFinite(windowHours)
        ? Math.round(windowHours * 3600)
        : null;

    const payload: Record<string, unknown> = {
      name: form.name,
      providerType: form.providerType,
      baseUrl: form.baseUrl,
      defaultModel: form.defaultModel,
      apiVersion: form.apiVersion,
      windowRequestLimit: windowReq,
      windowDurationSeconds,
      rpmLimit: form.rpmLimit.trim() ? Number(form.rpmLimit) : null,
      tpmLimit: form.tpmLimit.trim() ? Number(form.tpmLimit) : null,
    };

    if (form.apiKey.trim() || !editingId) {
      payload.apiKey = form.apiKey;
    }

    try {
      const endpoint = editingId
        ? `/api/providers/${editingId}`
        : "/api/providers";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!json.ok) {
        setFeedback({
          type: "error",
          message: json.error?.message ?? "Gagal menyimpan provider",
        });
        return;
      }

      setShowForm(false);
      setEditingId(null);
      setFeedback({
        type: "success",
        message: editingId
          ? "Provider berhasil diperbarui (API Key terenkripsi aman di server)."
          : "Provider baru berhasil ditambahkan & dienkripsi dengan AES-256-GCM.",
      });
      await loadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Terjadi kesalahan jaringan saat menyimpan provider.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTestConnection(id: string) {
    setTestingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/providers/${id}/test`, { method: "POST" });
      const json = await res.json();

      if (!json.ok) {
        setFeedback({
          type: "error",
          message: json.error?.message ?? "Pengujian koneksi gagal",
        });
        return;
      }

      const test = json.data.test;
      setFeedback({
        type: test.ok ? "success" : "error",
        message: test.ok
          ? `Koneksi berhasil (${test.latencyMs}ms via ${test.methodUsed}): ${test.message}`
          : `Koneksi gagal (HTTP ${test.httpStatus}): ${test.message}`,
      });
      await loadData();
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menjalankan test connection.",
      });
    } finally {
      setTestingId(null);
    }
  }

  async function handleToggleActive(provider: SafeProviderView) {
    try {
      const res = await fetch(`/api/providers/${provider.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: !provider.isActive }),
      });
      const json = await res.json();
      if (json.ok) {
        await loadData();
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal mengubah status aktif provider.",
      });
    }
  }

  async function handleDelete(provider: SafeProviderView) {
    try {
      const res = await fetch(`/api/providers/${provider.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.ok) {
        setFeedback({
          type: "success",
          message: `Provider "${provider.name}" telah dihapus.`,
        });
        await loadData();
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Gagal menghapus provider.",
      });
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Shield className="h-4 w-4 text-blue-400" />
          <span>
            API Key dienkripsi AES-256-GCM di server dan tidak pernah dikirim kembali ke browser.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
          <Button size="sm" onClick={openCreateForm}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Provider</span>
          </Button>
        </div>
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

      {/* Add / Edit Provider Modal Card */}
      {showForm && (
        <Card className="border-blue-500/30">
          <CardHeader>
            <div>
              <CardTitle>
                {editingId ? "Edit API Provider" : "Tambah API Provider Baru"}
              </CardTitle>
              <CardDescription>
                Mendukung Anthropic API resmi serta proxy/gateway yang kompatibel dengan format `/v1/messages`.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    providerType: "anthropic",
                    baseUrl: "https://api.anthropic.com",
                    windowRequestLimit: "500",
                    windowDurationHours: "5",
                  }))
                }
              >
                Preset 500 req / 5 jam
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                }}
              >
                Batal
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Nama Provider
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Claude Production / Agent Proxy"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Tipe Provider
                </label>
                <select
                  value={form.providerType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      providerType: e.target.value as
                        | "anthropic"
                        | "anthropic_compatible",
                    })
                  }
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="anthropic">Anthropic Official</option>
                  <option value="anthropic_compatible">Anthropic Compatible</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  API Base URL
                </label>
                <input
                  required
                  type="url"
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  placeholder="https://api.anthropic.com"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  API Key {editingId && "(kosongkan jika tidak diubah)"}
                </label>
                <input
                  required={!editingId}
                  type="password"
                  value={form.apiKey}
                  onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                  placeholder={editingId ? "•••••••• (tersimpan aman)" : "sk-ant-api03-..."}
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Default Model
                </label>
                <input
                  list="tokenwise-model-options"
                  required
                  value={form.defaultModel}
                  onChange={(e) =>
                    setForm({ ...form, defaultModel: e.target.value })
                  }
                  placeholder="claude-sonnet-4-20250514"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <datalist id="tokenwise-model-options">
                  {models.map((m) => (
                    <option key={m.modelId} value={m.modelId}>
                      {m.displayName}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Anthropic Version Header
                </label>
                <input
                  required
                  value={form.apiVersion}
                  onChange={(e) =>
                    setForm({ ...form, apiVersion: e.target.value })
                  }
                  placeholder="2023-06-01"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Rolling Window Request Limit
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.windowRequestLimit}
                  onChange={(e) =>
                    setForm({ ...form, windowRequestLimit: e.target.value })
                  }
                  placeholder="500"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Durasi Rolling Window (Jam)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0.1}
                  value={form.windowDurationHours}
                  onChange={(e) =>
                    setForm({ ...form, windowDurationHours: e.target.value })
                  }
                  placeholder="5"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  RPM Limit (Opsional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.rpmLimit}
                  onChange={(e) => setForm({ ...form, rpmLimit: e.target.value })}
                  placeholder="Opsional"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  TPM Limit (Opsional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.tpmLimit}
                  onChange={(e) => setForm({ ...form, tpmLimit: e.target.value })}
                  placeholder="Opsional"
                  className="h-9 w-full rounded-lg border border-slate-700/80 bg-[#080c14] px-3 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 md:col-span-2">
                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? "Menyimpan..."
                    : editingId
                      ? "Simpan Perubahan"
                      : "Simpan Provider"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Claude Code VS Code Setup Card */}
      <Card className="border-slate-800/90 bg-[#0b101b]">
        <CardHeader className="py-3.5">
          <div>
            <CardTitle>Claude Code (VS Code) Gateway Setup</CardTitle>
            <CardDescription>
              Arahkan Claude Code di VS Code ke TokenWise agar SSE streaming, tool calling, cache, dan kuota 500 req / 5 jam terpantau otomatis.
            </CardDescription>
          </div>
          <Badge variant="info">SSE + Tools Ready</Badge>
        </CardHeader>
        <CardContent className="space-y-2 py-3.5 text-xs">
          <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3 font-mono text-[11px] text-slate-300">
            <div># PowerShell / VS Code terminal atau settings env:</div>
            <div className="mt-1 text-blue-400">
              $env:ANTHROPIC_BASE_URL=&quot;http://localhost:3000&quot;
            </div>
            <div className="text-slate-400">
              # (atau http://localhost:3000/api — keduanya didukung via /v1/messages &amp; /v1/messages/count_tokens)
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Providers List */}
      {loading ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-slate-400">
            Memuat konfigurasi provider...
          </CardContent>
        </Card>
      ) : providers.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="Belum ada API Provider terhubung"
          description="Tambahkan Anthropic API atau provider kompatibel lengkap dengan batas rolling window request (mis. 500 request / 5 jam) agar TokenWise dapat melindungi kuota dan menguji koneksi."
          action={
            <Button onClick={openCreateForm}>
              <Plus className="h-4 w-4" />
              <span>Tambah Provider Pertama</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {providers.map((provider) => {
            const quota = provider.quota;
            const utilization = quota.utilizationPercent ?? 0;

            return (
              <Card
                key={provider.id}
                className={cn(!provider.isActive && "opacity-65")}
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">
                          {provider.name}
                        </h3>
                        <Badge variant="neutral">
                          {provider.providerType === "anthropic"
                            ? "Anthropic"
                            : "Anthropic Compatible"}
                        </Badge>
                        <Badge
                          variant={
                            provider.status === "connected"
                              ? "success"
                              : provider.status === "error"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {provider.status === "connected"
                            ? "Connected"
                            : provider.status === "error"
                              ? "Error"
                              : "Untested"}
                        </Badge>
                        {!provider.isActive && <Badge variant="neutral">Paused</Badge>}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-400">
                        <span>{provider.baseUrl}</span>
                        <span>Key: {provider.keyPreview}</span>
                        <span>Model: {provider.defaultModel}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={testingId === provider.id}
                        onClick={() => handleTestConnection(provider.id)}
                      >
                        <PlugZap className="h-3.5 w-3.5 text-blue-400" />
                        <span>
                          {testingId === provider.id
                            ? "Testing..."
                            : "Test Connection"}
                        </span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleActive(provider)}
                        title={provider.isActive ? "Pause provider" : "Enable provider"}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditForm(provider)}
                        title="Edit provider"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => handleDelete(provider)}
                        title="Hapus provider"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Rolling Window Quota Meter */}
                  <div className="rounded-lg border border-slate-800/80 bg-[#080c14] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-medium text-slate-300">
                        <Clock className="h-3.5 w-3.5 text-blue-400" />
                        <span>Rolling Window Request Quota</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          ({formatWindowDuration(provider.windowDurationSeconds)})
                        </span>
                      </div>
                      {quota.configured ? (
                        <span className="font-mono text-xs tabular-nums text-slate-200">
                          {quota.requestsUsed} / {quota.windowRequestLimit} used{" "}
                          <span className="text-slate-400">
                            ({quota.requestsRemaining} remaining)
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Belum dikonfigurasi
                        </span>
                      )}
                    </div>

                    {quota.configured && (
                      <div className="mt-2.5 space-y-1.5">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              quota.isExhausted
                                ? "bg-rose-500"
                                : utilization >= 80
                                  ? "bg-amber-500"
                                  : "bg-blue-500"
                            )}
                            style={{ width: `${utilization}%` }}
                          />
                        </div>
                        {quota.nextSlotRecoveryAt && (
                          <p className="font-mono text-[11px] text-slate-500">
                            Oldest slot recovers at:{" "}
                            {new Date(quota.nextSlotRecoveryAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {provider.lastError && (
                    <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 font-mono text-[11px] text-rose-300">
                      Last error: {provider.lastError}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
