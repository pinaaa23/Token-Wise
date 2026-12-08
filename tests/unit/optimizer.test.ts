import { describe, expect, it } from "vitest";
import {
  computeLineDiff,
  optimizePromptDeterministic,
} from "@/services/optimizer/optimizer-service";

describe("Smart Prompt Optimizer", () => {
  it("removes duplicate instructions and verbose filler while preserving constraints", () => {
    const prompt = `Could you please kindly help me to audit this API handler?

- You must return strictly valid JSON.
- Explain edge cases clearly.
- Explain edge cases clearly.
- Never omit input validation.

Thank you very much in advance!`;

    const res = optimizePromptDeterministic({ prompt });

    expect(res.tokensSaved).toBeGreaterThan(0);
    expect(res.optimizedTokens).toBeLessThan(res.originalTokens);
    expect(res.optimizedPrompt).toContain("You must return strictly valid JSON.");
    expect(res.optimizedPrompt).toContain("Never omit input validation.");
    expect(res.optimizedPrompt).not.toContain("Thank you very much in advance!");

    // Only one occurrence of the duplicate instruction remains
    const matches = res.optimizedPrompt.match(/Explain edge cases clearly\./g) ?? [];
    expect(matches).toHaveLength(1);
  });

  it("protects fenced code blocks verbatim", () => {
    const prompt = `Tolong bantu saya untuk review kode berikut:

\`\`\`ts
function  add(a: number,   b: number) {
  return a + b;
}
\`\`\`

Terima kasih banyak sebelumnya.`;

    const res = optimizePromptDeterministic({ prompt });

    expect(res.optimizedPrompt).toContain(
      "function  add(a: number,   b: number) {"
    );
    expect(res.optimizedPrompt).toContain("Review kode berikut:");
    expect(res.optimizedPrompt).not.toContain("Terima kasih banyak sebelumnya.");
  });

  it("never drops lines containing critical Indonesian or English constraints", () => {
    const prompt = `Tolong bantu saya untuk pastikan kamu wajib menggunakan format JSON dan jangan hapus field id.`;
    const res = optimizePromptDeterministic({ prompt });

    expect(res.optimizedPrompt).toContain("wajib menggunakan format JSON");
    expect(res.optimizedPrompt).toContain("jangan hapus field id");
  });

  it("computes accurate line diffs", () => {
    const diff = computeLineDiff("line1\nold line\nline3", "line1\nnew line\nline3");
    expect(diff.some((d) => d.type === "removed" && d.text === "old line")).toBe(
      true
    );
    expect(diff.some((d) => d.type === "added" && d.text === "new line")).toBe(
      true
    );
  });
});
