"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Pin,
  PinOff,
  Plus,
  Scissors,
  Sparkles,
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
import { cn, formatNumber } from "@/lib/utils";
import type {
  ContextMessageView,
  ContextProposal,
} from "@/services/context/context-service";

interface ConversationSummary {
  id: string;
  title: string;
  modelId: string;
  tokenBudget: number;
  autoSummarizeThreshold: number;
  activeMessageCount: number;
  pinnedCount: number;
  duplicateCount: number;
  activeTokens: number;
}

interface ConversationDetail {
  id: string;
  title: string;
  modelId: string;
  systemPrompt: string | null;
  tokenBudget: number;
  autoSummarizeThreshold: number;
  activeTokens: number;
  duplicateCount: number;
  pinnedCount: number;
  messages: ContextMessageView[];
}

export function ContextConsole() {
  const [threads, setThreads] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [proposal, setProposal] = useState<ContextProposal | null>(null);
  const [editableSummary, setEditableSummary] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // New conversation form
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSystemPrompt, setNewSystemPrompt] = useState(
    "You are a senior software architect. Always preserve exact API contracts."
  );
  const [newBudget, setNewBudget] = useState("8000");
  const [newThreshold, setNewThreshold] = useState("5000");

  // Add message form
  const [msgRole, setMsgRole] = useState<"user" | "assistant" | "system">("user");
  const [msgContent, setMsgContent] = useState("");
  const [msgPinned, setMsgPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/context/${id}`);
    const json = await res.json();
    if (json.ok) {
      setDetail(json.data);
    }
  }, []);

  const refreshThreads = useCallback(
    async (preferId?: string) => {
      const res = await fetch("/api/context");
      const json = await res.json();
      if (json.ok) {
        const list = json.data as ConversationSummary[];
        setThreads(list);
        const target = preferId ?? selectedId ?? list[0]?.id ?? null;
        setSelectedId(target);
        if (target) {
          await loadDetail(target);
        } else {
          setDetail(null);
        }
      }
    },
    [loadDetail, selectedId]
  );

  useEffect(() => {
    let active = true;
    fetch("/api/context")
      .then((res) => res.json())
      .then(async (json) => {
        if (!active || !json.ok) return;
        const list = json.data as ConversationSummary[];
        setThreads(list);
        if (list.length > 0) {
          setSelectedId(list[0].id);
          const detailRes = await fetch(`/api/context/${list[0].id}`);
          const detailJson = await detailRes.json();
          if (active && detailJson.ok) {
            setDetail(detailJson.data);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSelectThread(id: string) {
    setSelectedId(id);
    setProposal(null);
    await loadDetail(id);
  }

  async function handleCreateThread(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/context", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          systemPrompt: newSystemPrompt.trim() || undefined,
          tokenBudget: Number(newBudget) || 8000,
          autoSummarizeThreshold: Number(newThreshold) || 5000,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setFeedback({
          type: "error",
          message: json.error?.message ?? "Gagal membuat thread percakapan",
        });
        return;
      }

      setShowCreate(false);
      setNewTitle("");
      setProposal(null);
      await refreshThreads(json.data.id);
      setFeedback({
        type: "success",
        message: "Thread konteks baru berhasil dibuat.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !msgContent.trim()) return;
    setBusy(true);
    setProposal(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/context/${selectedId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          role: msgRole,
          content: msgContent,
          isPinned: msgPinned,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setMsgContent("");
        setMsgPinned(false);
        await refreshThreads(selectedId);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePin(msg: ContextMessageView) {
    if (!selectedId) return;
    const res = await fetch(`/api/context/messages/${msg.id}/pin`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isPinned: !msg.isPinned }),
    });
    if (res.ok) {
      setProposal(null);
      await refreshThreads(selectedId);
    }
  }

  async function handleProposeCleanup() {
    if (!selectedId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/context/${selectedId}/propose`, {
        method: "POST",
      });
      const json = await res.json();
      if (json.ok) {
        setProposal(json.data);
        setEditableSummary(json.data.proposedSummaryText ?? "");
        if (!json.data.requiresAction) {
          setFeedback({
            type: "success",
            message:
              "Konteks sudah efisien: tidak ditemukan duplikasi dan token masih di bawah ambang ringkasan.",
          });
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveApply() {
    if (!selectedId || !proposal) return;
    setBusy(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/context/${selectedId}/apply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          duplicateIdsToPrune: proposal.duplicateIdsToPrune,
          messageIdsToSummarize: proposal.messageIdsToSummarize,
          summaryText: editableSummary || proposal.proposedSummaryText,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setProposal(null);
        setDetail(json.data);
        await refreshThreads(selectedId);
        setFeedback({
          type: "success",
          message: `Pemangkasan konteks diterapkan (${proposal.tokensSaved} token dihemat, instruksi pinned tetap utuh).`,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteThread(id: string) {
    const res = await fetch(`/api/context/${id}`, { method: "DELETE" });
    if (res.ok) {
      setProposal(null);
      await refreshThreads();
    }
  }

  const budgetPercent = detail
    ? Math.min(100, Math.round((detail.activeTokens / detail.tokenBudget) * 100))
    : 0;

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Conversation Threads */}
      <Card className="lg:col-span-4">
        <CardHeader>
          <div>
            <CardTitle>Context Threads</CardTitle>
            <CardDescription>
              Kelola percakapan & anggaran token
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {showCreate && (
            <form
              onSubmit={handleCreateThread}
              className="space-y-3 rounded-lg border border-blue-500/30 bg-[#080c14] p-3"
            >
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Nama thread (mis. Refactor Auth)"
                className="h-8 w-full rounded-md border border-slate-700/80 bg-[#0e1420] px-2.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <textarea
                rows={2}
                value={newSystemPrompt}
                onChange={(e) => setNewSystemPrompt(e.target.value)}
                placeholder="System instruction inti..."
                className="w-full rounded-md border border-slate-700/80 bg-[#0e1420] p-2 font-mono text-[11px] text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400">Budget</label>
                  <input
                    type="number"
                    value={newBudget}
                    onChange={(e) => setNewBudget(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-700/80 bg-[#0e1420] px-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400">
                    Summarize At
                  </label>
                  <input
                    type="number"
                    value={newThreshold}
                    onChange={(e) => setNewThreshold(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-700/80 bg-[#0e1420] px-2 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCreate(false)}
                >
                  Batal
                </Button>
                <Button type="submit" size="sm" disabled={busy}>
                  Buat Thread
                </Button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Memuat thread...
            </div>
          ) : threads.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="Belum ada thread konteks"
              description="Buat thread untuk melacak duplikasi konteks dan menyetujui ringkasan percakapan panjang."
            />
          ) : (
            <div className="space-y-2">
              {threads.map((t) => (
                <div
                  key={t.id}
                  onClick={() => handleSelectThread(t.id)}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 transition-colors",
                    selectedId === t.id
                      ? "border-blue-500/40 bg-blue-500/10"
                      : "border-slate-800/80 bg-[#080c14] hover:border-slate-700"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-100">
                      {t.title}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteThread(t.id);
                      }}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                    <span>
                      {formatNumber(t.activeTokens)} / {formatNumber(t.tokenBudget)} tok
                    </span>
                    {t.duplicateCount > 0 && (
                      <Badge variant="warning">{t.duplicateCount} dup</Badge>
                    )}
                    {t.pinnedCount > 0 && (
                      <Badge variant="info">{t.pinnedCount} pin</Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right: Active Thread Context Workspace */}
      <div className="space-y-6 lg:col-span-8">
        {feedback && (
          <div
            className={cn(
              "flex items-start gap-2 rounded-xl border px-4 py-3 text-xs",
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

        {!detail ? (
          <Card>
            <CardContent className="py-16 text-center text-xs text-slate-400">
              Pilih atau buat thread percakapan di sebelah kiri untuk mengelola konteks.
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>{detail.title}</CardTitle>
                  <CardDescription>
                    Token Budget: {formatNumber(detail.activeTokens)} /{" "}
                    {formatNumber(detail.tokenBudget)} (Summarize threshold:{" "}
                    {formatNumber(detail.autoSummarizeThreshold)})
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  onClick={handleProposeCleanup}
                  disabled={busy}
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Analyze & Propose Trim</span>
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      budgetPercent >= 90
                        ? "bg-rose-500"
                        : budgetPercent >= 70
                          ? "bg-amber-500"
                          : "bg-blue-500"
                    )}
                    style={{ width: `${budgetPercent}%` }}
                  />
                </div>

                {detail.systemPrompt && (
                  <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-blue-300">
                      <span>Protected System Prompt</span>
                      <Badge variant="info">Always Kept</Badge>
                    </div>
                    <p className="font-mono text-xs text-slate-300">
                      {detail.systemPrompt}
                    </p>
                  </div>
                )}

                {/* User Approval Gate before trimming/summarizing */}
                {proposal && proposal.requiresAction && (
                  <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                        <Sparkles className="h-4 w-4" />
                        <span>Persetujuan Pemangkasan Konteks</span>
                      </div>
                      <Badge variant="success">
                        Hemat {proposal.tokensSaved} token ({proposal.tokensBefore} →{" "}
                        {proposal.tokensAfter})
                      </Badge>
                    </div>

                    <ul className="space-y-1 text-xs text-slate-300">
                      {proposal.reasons.map((r) => (
                        <li key={r}>• {r}</li>
                      ))}
                      <li>
                        • {proposal.pinnedPreservedIds.length} pesan pinned akan tetap dipertahankan utuh.
                      </li>
                    </ul>

                    {proposal.messageIdsToSummarize.length > 0 && (
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-300">
                          Ringkasan yang akan menggantikan {proposal.messageIdsToSummarize.length} pesan lama (dapat diedit):
                        </label>
                        <textarea
                          rows={4}
                          value={editableSummary}
                          onChange={(e) => setEditableSummary(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-[#080c14] p-2.5 font-mono text-xs text-slate-100"
                        />
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setProposal(null)}
                      >
                        Batalkan
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={handleApproveApply}
                      >
                        Approve & Apply Pruning
                      </Button>
                    </div>
                  </div>
                )}

                {/* Messages list */}
                <div className="space-y-2.5">
                  {detail.messages.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 bg-[#080c14] py-8 text-center text-xs text-slate-500">
                      Belum ada pesan di thread ini. Tambahkan pesan di bawah untuk menguji deteksi duplikasi & peringkasan.
                    </div>
                  ) : (
                    detail.messages.map((msg) => {
                      const inactive = msg.isPruned || msg.isSummarized;
                      return (
                        <div
                          key={msg.id}
                          className={cn(
                            "rounded-lg border p-3 text-xs",
                            inactive
                              ? "border-slate-800/50 bg-[#080c14]/50 opacity-50"
                              : msg.isPinned
                                ? "border-blue-500/30 bg-[#0b1220]"
                                : msg.isDuplicate
                                  ? "border-amber-500/30 bg-amber-500/5"
                                  : "border-slate-800 bg-[#080c14]"
                          )}
                        >
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="neutral">{msg.role}</Badge>
                              <span className="font-mono text-[11px] text-slate-400">
                                {msg.tokenCount} tok
                              </span>
                              {msg.isPinned && <Badge variant="info">Pinned</Badge>}
                              {msg.isDuplicate && !inactive && (
                                <Badge variant="warning">Duplicate Context</Badge>
                              )}
                              {msg.isPruned && <Badge variant="danger">Pruned</Badge>}
                              {msg.isSummarized && (
                                <Badge variant="neutral">Summarized</Badge>
                              )}
                            </div>

                            {!inactive && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleTogglePin(msg)}
                                title={
                                  msg.isPinned
                                    ? "Lepas perlindungan pin"
                                    : "Pin agar tidak dipangkas"
                                }
                              >
                                {msg.isPinned ? (
                                  <PinOff className="h-3.5 w-3.5 text-blue-400" />
                                ) : (
                                  <Pin className="h-3.5 w-3.5 text-slate-400" />
                                )}
                              </Button>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-200">
                            {msg.content}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Add Message Form */}
                <form
                  onSubmit={handleAddMessage}
                  className="space-y-3 rounded-lg border border-slate-800 bg-[#080c14] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <select
                      value={msgRole}
                      onChange={(e) =>
                        setMsgRole(
                          e.target.value as "user" | "assistant" | "system"
                        )
                      }
                      className="h-8 rounded-md border border-slate-700/80 bg-[#0e1420] px-2.5 text-xs text-slate-100"
                    >
                      <option value="user">user</option>
                      <option value="assistant">assistant</option>
                      <option value="system">system</option>
                    </select>

                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={msgPinned}
                        onChange={(e) => setMsgPinned(e.target.checked)}
                        className="h-3.5 w-3.5 accent-blue-500"
                      />
                      <span>Pin / Lindungi instruksi ini</span>
                    </label>
                  </div>

                  <textarea
                    rows={3}
                    required
                    value={msgContent}
                    onChange={(e) => setMsgContent(e.target.value)}
                    placeholder="Tambahkan pesan atau blok konteks ke thread..."
                    className="w-full rounded-md border border-slate-700/80 bg-[#0e1420] p-2.5 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />

                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={busy || !msgContent.trim()}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Tambah ke Konteks</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
