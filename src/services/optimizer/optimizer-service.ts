import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { calculateCostUsd, resolveModelPricing } from "@/lib/pricing";
import { estimateTextTokens } from "@/lib/tokenizer";

export interface OptimizationRuleMatch {
  ruleId: string;
  label: string;
  description: string;
  occurrences: number;
}

export interface DiffLine {
  type: "unchanged" | "removed" | "added";
  text: string;
}

export interface PromptAnalysisResult {
  optimizationId: string | null;
  originalPrompt: string;
  optimizedPrompt: string;
  mode: "deterministic" | "hybrid_llm";
  originalTokens: number;
  optimizedTokens: number;
  tokensSaved: number;
  reductionPercent: number;
  estimatedSavingsUsd: number;
  tokenCountSource: "estimated_local";
  appliedRules: OptimizationRuleMatch[];
  diff: DiffLine[];
  preservedSafetyChecks: string[];
}

const CONSTRAINT_KEYWORDS = [
  /\bmust\b/i,
  /\bnever\b/i,
  /\bdo not\b/i,
  /\bdon't\b/i,
  /\balways\b/i,
  /\bonly\b/i,
  /\bstrictly\b/i,
  /\brequire[sd]?\b/i,
  /\bharus\b/i,
  /\bwajib\b/i,
  /\bjangan\b/i,
  /\bhanya\b/i,
  /\bformat\b/i,
  /\bjson\b/i,
  /\bschema\b/i,
  /\bsql\b/i,
];

const FILLER_PREFIX_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern:
      /^(?:please\s+)?(?:kindly\s+)?i\s+would\s+(?:really\s+)?appreciate\s+it\s+if\s+you\s+(?:could|can|would)\s+/i,
    label: "Verbose English request wrapper",
  },
  {
    pattern: /^(?:could|can|would)\s+you\s+(?:please\s+)?(?:kindly\s+)?help\s+me\s+(?:to\s+)?/i,
    label: "Conversational helper prefix",
  },
  {
    pattern: /^(?:as\s+an\s+ai(?:\s+assistant)?,?\s*please\s+)/i,
    label: "Redundant AI persona prefix",
  },
  {
    pattern: /^(?:for\s+your\s+information,?\s*(?:please\s+)?note\s+that\s+)/i,
    label: "Redundant FYI lead-in",
  },
  {
    pattern: /^(?:in\s+order\s+to\s+(?:do|achieve)\s+this,?\s*(?:please\s+)?)/i,
    label: "Verbose transition phrase",
  },
  {
    pattern: /^(?:please\s+make\s+sure\s+that\s+you\s+)/i,
    label: "Redundant politeness wrapper",
  },
  {
    pattern: /^(?:tolong\s+bantu\s+saya\s+untuk\s+)/i,
    label: "Filler pembuka bahasa Indonesia",
  },
  {
    pattern: /^(?:mohon\s+dengan\s+sangat\s+(?:untuk\s+)?)/i,
    label: "Frasa kesopanan berlebih",
  },
  {
    pattern: /^(?:apakah\s+kamu\s+bisa\s+(?:membantu\s+saya\s+)?(?:untuk\s+)?)/i,
    label: "Pertanyaan pembuka tidak langsung",
  },
  {
    pattern: /^(?:bisa\s+tolong\s+)/i,
    label: "Prefix percakapan redundan",
  },
];

const STANDALONE_COURTESY_PATTERNS: RegExp[] = [
  /^(?:thank\s+you(?:\s+very\s+much)?(?:\s+in\s+advance)?[.!]*)$/i,
  /^(?:thanks(?:\s+in\s+advance)?[.!]*)$/i,
  /^(?:terima\s+kasih(?:\s+banyak)?(?:\s+sebelumnya)?[.!]*)$/i,
  /^(?:makasih(?:\s+sebelumnya)?[.!]*)$/i,
];

function containsCriticalConstraint(line: string): boolean {
  return CONSTRAINT_KEYWORDS.some((rx) => rx.test(line));
}

function capitalizeFirst(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Extract fenced code blocks (```...```) so optimization never corrupts code or indentation.
 */
function extractProtectedBlocks(input: string): {
  masked: string;
  blocks: Map<string, string>;
} {
  const blocks = new Map<string, string>();
  let index = 0;

  const masked = input.replace(/```[\s\S]*?```/g, (match) => {
    const token = `__TOKENWISE_CODE_BLOCK_${index}__`;
    blocks.set(token, match);
    index += 1;
    return token;
  });

  return { masked, blocks };
}

function restoreProtectedBlocks(
  text: string,
  blocks: Map<string, string>
): string {
  let restored = text;
  for (const [token, original] of blocks.entries()) {
    restored = restored.replace(token, original);
  }
  return restored;
}

function normalizeForDuplicateComparison(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .toLowerCase();
}

/**
 * Compute a simple LCS-based line diff between original and optimized prompts.
 */
export function computeLineDiff(before: string, after: string): DiffLine[] {
  const aLines = before.replace(/\r\n/g, "\n").split("\n");
  const bLines = after.replace(/\r\n/g, "\n").split("\n");

  const n = aLines.length;
  const m = bLines.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array<number>(m + 1).fill(0)
  );

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (aLines[i] === bLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (aLines[i] === bLines[j]) {
      diff.push({ type: "unchanged", text: aLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ type: "removed", text: aLines[i] });
      i += 1;
    } else {
      diff.push({ type: "added", text: bLines[j] });
      j += 1;
    }
  }

  while (i < n) {
    diff.push({ type: "removed", text: aLines[i] });
    i += 1;
  }
  while (j < m) {
    diff.push({ type: "added", text: bLines[j] });
    j += 1;
  }

  return diff;
}

/**
 * Deterministic prompt optimization that eliminates duplicate instructions,
 * redundant conversational filler, and whitespace bloat while preserving
 * code blocks, constraints, and core user intent.
 */
export function optimizePromptDeterministic(params: {
  prompt: string;
  modelId?: string;
}): Omit<PromptAnalysisResult, "optimizationId"> {
  const originalPrompt = params.prompt.replace(/\r\n/g, "\n").trim();
  const modelPricing = resolveModelPricing(
    params.modelId ?? "claude-sonnet-4-20250514"
  );

  if (!originalPrompt) {
    return {
      originalPrompt: "",
      optimizedPrompt: "",
      mode: "deterministic",
      originalTokens: 0,
      optimizedTokens: 0,
      tokensSaved: 0,
      reductionPercent: 0,
      estimatedSavingsUsd: 0,
      tokenCountSource: "estimated_local",
      appliedRules: [],
      diff: [],
      preservedSafetyChecks: ["Empty prompt — no optimization applied."],
    };
  }

  const { masked, blocks } = extractProtectedBlocks(originalPrompt);
  const rulesCounter = new Map<string, OptimizationRuleMatch>();

  const recordRule = (ruleId: string, label: string, description: string) => {
    const existing = rulesCounter.get(ruleId);
    if (existing) {
      existing.occurrences += 1;
    } else {
      rulesCounter.set(ruleId, { ruleId, label, description, occurrences: 1 });
    }
  };

  const rawLines = masked.split("\n");
  const seenNormalized = new Set<string>();
  const processedLines: string[] = [];

  for (const rawLine of rawLines) {
    if (rawLine.includes("__TOKENWISE_CODE_BLOCK_")) {
      processedLines.push(rawLine);
      continue;
    }

    let line = rawLine.replace(/[ \t]+$/g, "");
    const collapsedSpaces = line.replace(/(\S)[ \t]{2,}/g, "$1 ");
    if (collapsedSpaces !== line) {
      line = collapsedSpaces;
      recordRule(
        "whitespace_cleanup",
        "Whitespace Normalization",
        "Menghapus spasi berlebih tanpa mengubah struktur kode"
      );
    }

    const trimmed = line.trim();
    if (!trimmed) {
      processedLines.push("");
      continue;
    }

    // Remove pure courtesy closing lines (never strip if constraint keywords exist).
    if (
      !containsCriticalConstraint(trimmed) &&
      STANDALONE_COURTESY_PATTERNS.some((rx) => rx.test(trimmed))
    ) {
      recordRule(
        "courtesy_tail_removal",
        "Filler Courtesy Removal",
        "Menghapus kalimat penutup basa-basi yang tidak memengaruhi instruksi"
      );
      continue;
    }

    // Strip conversational filler prefixes while protecting constraint lines.
    for (const { pattern } of FILLER_PREFIX_PATTERNS) {
      if (pattern.test(trimmed) && !containsCriticalConstraint(trimmed)) {
        const stripped = trimmed.replace(pattern, "").trim();
        if (stripped.length >= 8) {
          const leadingWhitespace = line.match(/^\s*/)?.[0] ?? "";
          line = `${leadingWhitespace}${capitalizeFirst(stripped)}`;
          recordRule(
            "filler_prefix_reduction",
            "Filler Phrase Trimming",
            "Memangkas frasa pembuka percakapan sambil mempertahankan perintah inti"
          );
          break;
        }
      }
    }

    // Deduplicate identical or near-identical instruction lines (>= 18 chars).
    const norm = normalizeForDuplicateComparison(line);
    const isStructuralHeading = /^#{1,6}\s/.test(trimmed) || /^[-=]{3,}$/.test(trimmed);
    if (!isStructuralHeading && norm.length >= 18) {
      if (seenNormalized.has(norm)) {
        recordRule(
          "duplicate_instruction_removal",
          "Duplicate Instruction Removal",
          "Menghapus instruksi atau kalimat berulang dengan tetap mempertahankan kemunculan pertama"
        );
        continue;
      }
      seenNormalized.add(norm);
    }

    processedLines.push(line);
  }

  let optimizedMasked = processedLines.join("\n");
  const collapsedBlankLines = optimizedMasked.replace(/\n{3,}/g, "\n\n").trim();
  if (collapsedBlankLines !== optimizedMasked) {
    optimizedMasked = collapsedBlankLines;
    recordRule(
      "blank_line_collapse",
      "Blank Line Compaction",
      "Mengurangi baris kosong beruntun menjadi maksimal satu baris pemisah"
    );
  }

  const candidateOptimized = restoreProtectedBlocks(optimizedMasked, blocks);
  const originalTokens = estimateTextTokens(originalPrompt);
  const candidateTokens = estimateTextTokens(candidateOptimized);

  // Safety guarantee: never return an "optimized" prompt that uses more tokens than original.
  const optimizedPrompt =
    candidateTokens <= originalTokens ? candidateOptimized : originalPrompt;
  const optimizedTokens = estimateTextTokens(optimizedPrompt);
  const tokensSaved = Math.max(0, originalTokens - optimizedTokens);
  const reductionPercent =
    originalTokens > 0
      ? Number(((tokensSaved / originalTokens) * 100).toFixed(1))
      : 0;
  const estimatedSavingsUsd = calculateCostUsd(tokensSaved, 0, modelPricing);

  const preservedSafetyChecks: string[] = [];
  if (blocks.size > 0) {
    preservedSafetyChecks.push(
      `${blocks.size} fenced code/schema block(s) preserved verbatim.`
    );
  }
  preservedSafetyChecks.push(
    "Constraint keywords (must, never, harus, wajib, format, JSON) protected from truncation."
  );

  return {
    originalPrompt,
    optimizedPrompt,
    mode: "deterministic",
    originalTokens,
    optimizedTokens,
    tokensSaved,
    reductionPercent,
    estimatedSavingsUsd,
    tokenCountSource: "estimated_local",
    appliedRules: Array.from(rulesCounter.values()),
    diff: computeLineDiff(originalPrompt, optimizedPrompt),
    preservedSafetyChecks,
  };
}

export async function analyzeAndOptionallySaveOptimization(params: {
  prompt: string;
  modelId?: string;
  persist?: boolean;
  userAccepted?: boolean;
}): Promise<PromptAnalysisResult> {
  const analysis = optimizePromptDeterministic({
    prompt: params.prompt,
    modelId: params.modelId,
  });

  if (!params.persist) {
    return {
      ...analysis,
      optimizationId: null,
    };
  }

  const saved = await prisma.promptOptimization.create({
    data: {
      originalPrompt: analysis.originalPrompt,
      optimizedPrompt: analysis.optimizedPrompt,
      optimizationMode: "deterministic",
      appliedRules: analysis.appliedRules as unknown as Prisma.InputJsonValue,
      originalTokens: analysis.originalTokens,
      optimizedTokens: analysis.optimizedTokens,
      tokensSaved: analysis.tokensSaved,
      tokenCountSource: "estimated_local",
      userAccepted: params.userAccepted ?? false,
    },
  });

  return {
    ...analysis,
    optimizationId: saved.id,
  };
}

export async function listRecentOptimizations(limit = 20) {
  const rows = await prisma.promptOptimization.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(50, Math.max(1, limit)),
  });

  return rows.map((row) => ({
    id: row.id,
    originalPrompt: row.originalPrompt,
    optimizedPrompt: row.optimizedPrompt,
    optimizationMode: row.optimizationMode,
    appliedRules: Array.isArray(row.appliedRules) ? row.appliedRules : [],
    originalTokens: row.originalTokens,
    optimizedTokens: row.optimizedTokens,
    tokensSaved: row.tokensSaved,
    tokenCountSource: row.tokenCountSource,
    userAccepted: row.userAccepted,
    createdAt: row.createdAt.toISOString(),
  }));
}
