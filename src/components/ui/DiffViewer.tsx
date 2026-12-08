"use client";

import { cn } from "@/lib/utils";
import type { DiffLine } from "@/services/optimizer/optimizer-service";

interface DiffViewerProps {
  lines: DiffLine[];
  className?: string;
}

export function DiffViewer({ lines, className }: DiffViewerProps) {
  if (lines.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800 bg-[#080c14] p-4 text-xs text-slate-500">
        Tidak ada perubahan yang terdeteksi.
      </div>
    );
  }

  return (
    <div
      className={cn(
        "max-h-96 overflow-auto rounded-lg border border-slate-800 bg-[#080c14] font-mono text-xs",
        className
      )}
    >
      {lines.map((line, index) => (
        <div
          key={`${index}-${line.type}`}
          className={cn(
            "flex gap-3 border-b border-slate-900/60 px-3 py-1 leading-relaxed last:border-b-0",
            line.type === "removed" && "bg-rose-500/10 text-rose-300",
            line.type === "added" && "bg-emerald-500/10 text-emerald-300",
            line.type === "unchanged" && "text-slate-300"
          )}
        >
          <span className="w-4 shrink-0 select-none text-slate-500">
            {line.type === "removed" ? "-" : line.type === "added" ? "+" : " "}
          </span>
          <span className="whitespace-pre-wrap break-words">
            {line.text.length > 0 ? line.text : " "}
          </span>
        </div>
      ))}
    </div>
  );
}
