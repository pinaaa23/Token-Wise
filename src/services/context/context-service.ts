import type { ConversationMessage, MessageRole, Prisma } from "@prisma/client";
import { sha256Hex } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { estimateTextTokens } from "@/lib/tokenizer";

export interface ContextMessageView {
  id: string;
  role: MessageRole;
  content: string;
  contentHash: string;
  tokenCount: number;
  isPinned: boolean;
  isSummarized: boolean;
  isPruned: boolean;
  isDuplicate: boolean;
  sequenceOrder: number;
  createdAt: string;
}

export interface ContextProposal {
  conversationId: string;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  duplicateIdsToPrune: string[];
  messageIdsToSummarize: string[];
  pinnedPreservedIds: string[];
  proposedSummaryText: string | null;
  requiresAction: boolean;
  reasons: string[];
}

export function normalizeContentForHash(content: string): string {
  return content.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim().toLowerCase();
}

export function computeMessageContentHash(content: string): string {
  return sha256Hex(normalizeContentForHash(content));
}

/**
 * Pure deterministic summarization of older conversation messages,
 * extracting key directives and user/assistant milestones cleanly.
 */
export function buildExtractiveContextSummary(
  messages: Array<Pick<ConversationMessage, "role" | "content">>
): string {
  if (messages.length === 0) return "";

  const bullets = messages.map((msg, idx) => {
    const cleaned = msg.content.replace(/\s+/g, " ").trim();
    const snippet =
      cleaned.length > 160 ? `${cleaned.slice(0, 157)}...` : cleaned;
    return `${idx + 1}. [${msg.role}] ${snippet}`;
  });

  return `[Context Summary of ${messages.length} earlier messages]\n${bullets.join("\n")}`;
}

/**
 * Pure proposal generator: identifies duplicate non-pinned messages and older
 * turns exceeding autoSummarizeThreshold without mutating any state.
 */
export function generateContextTrimProposal(params: {
  conversationId: string;
  systemPrompt?: string | null;
  tokenBudget: number;
  autoSummarizeThreshold: number;
  activeMessages: ConversationMessage[];
}): ContextProposal {
  const {
    conversationId,
    systemPrompt,
    tokenBudget,
    autoSummarizeThreshold,
    activeMessages,
  } = params;

  const systemTokens = systemPrompt?.trim()
    ? estimateTextTokens(systemPrompt) + 6
    : 0;
  const activeTokens =
    systemTokens +
    activeMessages.reduce((sum, m) => sum + m.tokenCount + 4, 0);

  const seenHashes = new Set<string>();
  const duplicateIdsToPrune: string[] = [];
  const pinnedPreservedIds: string[] = [];

  for (const msg of activeMessages) {
    if (msg.isPinned) {
      pinnedPreservedIds.push(msg.id);
      seenHashes.add(msg.contentHash);
      continue;
    }

    if (seenHashes.has(msg.contentHash)) {
      duplicateIdsToPrune.push(msg.id);
    } else {
      seenHashes.add(msg.contentHash);
    }
  }

  const duplicateSet = new Set(duplicateIdsToPrune);
  const remainingAfterDedup = activeMessages.filter(
    (m) => !duplicateSet.has(m.id)
  );
  const tokensAfterDedup =
    systemTokens +
    remainingAfterDedup.reduce((sum, m) => sum + m.tokenCount + 4, 0);

  const messageIdsToSummarize: string[] = [];
  let proposedSummaryText: string | null = null;
  const reasons: string[] = [];

  if (duplicateIdsToPrune.length > 0) {
    reasons.push(
      `Terdeteksi ${duplicateIdsToPrune.length} blok konteks/pesan berulang yang aman dipangkas.`
    );
  }

  const triggerThreshold = Math.min(tokenBudget, autoSummarizeThreshold);
  if (tokensAfterDedup > triggerThreshold && remainingAfterDedup.length > 3) {
    // Keep pinned messages + the most recent 2 turns intact; summarize older unpinned messages.
    const recentTailIds = new Set(
      remainingAfterDedup.slice(-2).map((m) => m.id)
    );
    const candidates = remainingAfterDedup.filter(
      (m) => !m.isPinned && !recentTailIds.has(m.id)
    );

    if (candidates.length >= 2) {
      for (const c of candidates) {
        messageIdsToSummarize.push(c.id);
      }
      proposedSummaryText = buildExtractiveContextSummary(candidates);
      reasons.push(
        `Total token (${tokensAfterDedup}) melewati ambang batas (${triggerThreshold}); ${candidates.length} pesan lama dapat diringkas.`
      );
    }
  }

  const summarizeSet = new Set(messageIdsToSummarize);
  const summaryTokenCount = proposedSummaryText
    ? estimateTextTokens(proposedSummaryText) + 4
    : 0;

  const tokensAfter =
    systemTokens +
    remainingAfterDedup
      .filter((m) => !summarizeSet.has(m.id))
      .reduce((sum, m) => sum + m.tokenCount + 4, 0) +
    summaryTokenCount;

  const tokensSaved = Math.max(0, activeTokens - tokensAfter);

  return {
    conversationId,
    tokensBefore: activeTokens,
    tokensAfter,
    tokensSaved,
    duplicateIdsToPrune,
    messageIdsToSummarize,
    pinnedPreservedIds,
    proposedSummaryText,
    requiresAction:
      duplicateIdsToPrune.length > 0 || messageIdsToSummarize.length > 0,
    reasons,
  };
}

export async function listConversations() {
  const threads = await prisma.conversation.findMany({
    include: {
      provider: { select: { id: true, name: true } },
      messages: {
        where: { isPruned: false, isSummarized: false },
        select: {
          id: true,
          contentHash: true,
          tokenCount: true,
          isPinned: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return threads.map((t) => {
    const sysTokens = t.systemPrompt?.trim()
      ? estimateTextTokens(t.systemPrompt) + 6
      : 0;
    const msgTokens = t.messages.reduce((s, m) => s + m.tokenCount + 4, 0);
    const seen = new Set<string>();
    let duplicateCount = 0;
    for (const m of t.messages) {
      if (seen.has(m.contentHash)) duplicateCount += 1;
      seen.add(m.contentHash);
    }

    return {
      id: t.id,
      title: t.title,
      providerId: t.providerId,
      providerName: t.provider?.name ?? null,
      modelId: t.modelId,
      systemPrompt: t.systemPrompt,
      tokenBudget: t.tokenBudget,
      autoSummarizeThreshold: t.autoSummarizeThreshold,
      activeMessageCount: t.messages.length,
      pinnedCount: t.messages.filter((m) => m.isPinned).length,
      duplicateCount,
      activeTokens: sysTokens + msgTokens,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  });
}

export async function createConversation(input: {
  title: string;
  providerId?: string | null;
  modelId: string;
  systemPrompt?: string;
  tokenBudget: number;
  autoSummarizeThreshold: number;
}) {
  const created = await prisma.conversation.create({
    data: {
      title: input.title,
      providerId: input.providerId ?? null,
      modelId: input.modelId,
      systemPrompt: input.systemPrompt?.trim() || null,
      tokenBudget: input.tokenBudget,
      autoSummarizeThreshold: input.autoSummarizeThreshold,
    },
  });
  return created;
}

export async function getConversationDetail(id: string) {
  const thread = await prisma.conversation.findUnique({
    where: { id },
    include: {
      provider: { select: { id: true, name: true } },
      messages: {
        orderBy: { sequenceOrder: "asc" },
      },
    },
  });

  if (!thread) return null;

  const activeMessages = thread.messages.filter(
    (m) => !m.isPruned && !m.isSummarized
  );

  const seenHashes = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const msg of activeMessages) {
    if (!msg.isPinned && seenHashes.has(msg.contentHash)) {
      duplicateIds.add(msg.id);
    }
    seenHashes.add(msg.contentHash);
  }

  const sysTokens = thread.systemPrompt?.trim()
    ? estimateTextTokens(thread.systemPrompt) + 6
    : 0;
  const activeTokens =
    sysTokens + activeMessages.reduce((s, m) => s + m.tokenCount + 4, 0);

  const messagesView: ContextMessageView[] = thread.messages.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    contentHash: m.contentHash,
    tokenCount: m.tokenCount,
    isPinned: m.isPinned,
    isSummarized: m.isSummarized,
    isPruned: m.isPruned,
    isDuplicate: duplicateIds.has(m.id),
    sequenceOrder: m.sequenceOrder,
    createdAt: m.createdAt.toISOString(),
  }));

  return {
    id: thread.id,
    title: thread.title,
    providerId: thread.providerId,
    providerName: thread.provider?.name ?? null,
    modelId: thread.modelId,
    systemPrompt: thread.systemPrompt,
    tokenBudget: thread.tokenBudget,
    autoSummarizeThreshold: thread.autoSummarizeThreshold,
    activeTokens,
    duplicateCount: duplicateIds.size,
    pinnedCount: activeMessages.filter((m) => m.isPinned).length,
    messages: messagesView,
  };
}

export async function addMessageToConversation(
  conversationId: string,
  input: { role: MessageRole; content: string; isPinned?: boolean }
) {
  const existing = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true },
  });
  if (!existing) return null;

  const lastMessage = await prisma.conversationMessage.findFirst({
    where: { conversationId },
    orderBy: { sequenceOrder: "desc" },
    select: { sequenceOrder: true },
  });

  const nextOrder = (lastMessage?.sequenceOrder ?? 0) + 1;
  const created = await prisma.conversationMessage.create({
    data: {
      conversationId,
      role: input.role,
      content: input.content,
      contentHash: computeMessageContentHash(input.content),
      tokenCount: estimateTextTokens(input.content),
      isPinned: input.isPinned ?? false,
      sequenceOrder: nextOrder,
    },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  return created;
}

export async function toggleMessagePin(messageId: string, isPinned: boolean) {
  const existing = await prisma.conversationMessage.findUnique({
    where: { id: messageId },
  });
  if (!existing) return null;

  return prisma.conversationMessage.update({
    where: { id: messageId },
    data: { isPinned },
  });
}

export async function proposePruningForConversation(
  conversationId: string
): Promise<ContextProposal | null> {
  const thread = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: {
        where: { isPruned: false, isSummarized: false },
        orderBy: { sequenceOrder: "asc" },
      },
    },
  });

  if (!thread) return null;

  return generateContextTrimProposal({
    conversationId: thread.id,
    systemPrompt: thread.systemPrompt,
    tokenBudget: thread.tokenBudget,
    autoSummarizeThreshold: thread.autoSummarizeThreshold,
    activeMessages: thread.messages,
  });
}

export async function applyContextPruning(
  conversationId: string,
  input: {
    duplicateIdsToPrune: string[];
    messageIdsToSummarize: string[];
    summaryText?: string | null;
  }
) {
  const thread = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: {
        where: { isPruned: false, isSummarized: false },
        orderBy: { sequenceOrder: "asc" },
      },
    },
  });

  if (!thread) return null;

  // Never prune or summarize pinned messages regardless of client input.
  const pinnedIds = new Set(
    thread.messages.filter((m) => m.isPinned).map((m) => m.id)
  );
  const safePruneIds = input.duplicateIdsToPrune.filter((id) => !pinnedIds.has(id));
  const safeSummarizeIds = input.messageIdsToSummarize.filter(
    (id) => !pinnedIds.has(id)
  );

  await prisma.$transaction(async (tx) => {
    if (safePruneIds.length > 0) {
      await tx.conversationMessage.updateMany({
        where: {
          conversationId,
          id: { in: safePruneIds },
          isPinned: false,
        },
        data: { isPruned: true },
      });
    }

    if (safeSummarizeIds.length > 0 && input.summaryText?.trim()) {
      const summarizedRows = await tx.conversationMessage.findMany({
        where: {
          conversationId,
          id: { in: safeSummarizeIds },
          isPinned: false,
        },
        orderBy: { sequenceOrder: "asc" },
        select: { id: true, sequenceOrder: true },
      });

      if (summarizedRows.length > 0) {
        await tx.conversationMessage.updateMany({
          where: { id: { in: summarizedRows.map((r) => r.id) } },
          data: { isSummarized: true },
        });

        const anchorOrder = summarizedRows[0].sequenceOrder;
        await tx.conversationMessage.create({
          data: {
            conversationId,
            role: "system",
            content: input.summaryText.trim(),
            contentHash: computeMessageContentHash(input.summaryText),
            tokenCount: estimateTextTokens(input.summaryText),
            isPinned: true,
            summaryOfIds: summarizedRows.map((r) => r.id) as Prisma.InputJsonValue,
            sequenceOrder: anchorOrder,
          },
        });
      }
    }

    await tx.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
  });

  return getConversationDetail(conversationId);
}

export async function deleteConversation(id: string): Promise<boolean> {
  const existing = await prisma.conversation.findUnique({ where: { id } });
  if (!existing) return false;
  await prisma.conversation.delete({ where: { id } });
  return true;
}
