import { describe, expect, it } from "vitest";
import type { ConversationMessage } from "@prisma/client";
import {
  computeMessageContentHash,
  generateContextTrimProposal,
} from "@/services/context/context-service";

function makeMsg(
  id: string,
  role: "system" | "user" | "assistant",
  content: string,
  seq: number,
  isPinned = false
): ConversationMessage {
  return {
    id,
    conversationId: "conv-1",
    role,
    content,
    contentHash: computeMessageContentHash(content),
    tokenCount: Math.max(10, Math.ceil(content.length / 4)),
    isPinned,
    isSummarized: false,
    isPruned: false,
    summaryOfIds: null,
    sequenceOrder: seq,
    createdAt: new Date("2026-12-08T10:00:00Z"),
  };
}

describe("Context Manager trim proposal", () => {
  it("flags duplicate unpinned messages while protecting pinned instructions", () => {
    const pinnedInstruction = makeMsg(
      "m1",
      "system",
      "Always respond with TypeScript strict mode code.",
      1,
      true
    );
    const firstTurn = makeMsg(
      "m2",
      "user",
      "Repeated context block about database schema and constraints.",
      2,
      false
    );
    const duplicateTurn = makeMsg(
      "m3",
      "user",
      "Repeated context block about database schema and constraints.",
      3,
      false
    );
    const pinnedDuplicate = makeMsg(
      "m4",
      "system",
      "Always respond with TypeScript strict mode code.",
      4,
      true
    );

    const proposal = generateContextTrimProposal({
      conversationId: "conv-1",
      tokenBudget: 8000,
      autoSummarizeThreshold: 5000,
      activeMessages: [
        pinnedInstruction,
        firstTurn,
        duplicateTurn,
        pinnedDuplicate,
      ],
    });

    expect(proposal.duplicateIdsToPrune).toEqual(["m3"]);
    expect(proposal.pinnedPreservedIds).toContain("m1");
    expect(proposal.pinnedPreservedIds).toContain("m4");
    expect(proposal.tokensSaved).toBeGreaterThan(0);
    expect(proposal.requiresAction).toBe(true);
  });

  it("proposes summarization when active tokens exceed threshold while keeping recent 2 turns", () => {
    const longText1 = "First detailed architectural discussion about auth tokens. ".repeat(15);
    const longText2 = "Second detailed architectural discussion about Postgres schemas. ".repeat(15);
    const longText3 = "Third detailed architectural discussion about cache invalidation. ".repeat(15);
    const messages: ConversationMessage[] = [
      makeMsg("p1", "system", "Core pinned rule.", 1, true),
      makeMsg("u1", "user", longText1, 2, false),
      makeMsg("a1", "assistant", longText2, 3, false),
      makeMsg("u2", "user", longText3, 4, false),
      makeMsg("a2", "assistant", "Recent reply.", 5, false),
      makeMsg("u3", "user", "Latest question.", 6, false),
    ];

    const proposal = generateContextTrimProposal({
      conversationId: "conv-1",
      tokenBudget: 1000,
      autoSummarizeThreshold: 200,
      activeMessages: messages,
    });

    expect(proposal.messageIdsToSummarize).toEqual(["u1", "a1", "u2"]);
    expect(proposal.messageIdsToSummarize).not.toContain("p1");
    expect(proposal.messageIdsToSummarize).not.toContain("a2");
    expect(proposal.messageIdsToSummarize).not.toContain("u3");
    expect(proposal.proposedSummaryText).toContain("[Context Summary of 3 earlier messages]");
    expect(proposal.tokensAfter).toBeLessThan(proposal.tokensBefore);
  });
});
