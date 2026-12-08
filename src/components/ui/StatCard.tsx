import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge, type BadgeVariant } from "./Badge";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  badgeText?: string;
  badgeVariant?: BadgeVariant;
  icon?: LucideIcon;
  className?: string;
}

export function StatCard({
  label,
  value,
  hint,
  badgeText,
  badgeVariant = "neutral",
  icon: Icon,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-800/90 bg-[#0e1420] p-5 transition-colors hover:border-slate-700/90",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {Icon && (
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#141c2b] text-blue-400">
            <Icon className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <span className="font-mono text-2xl font-semibold tracking-tight text-slate-100 tabular-nums">
          {value}
        </span>
        {badgeText && <Badge variant={badgeVariant}>{badgeText}</Badge>}
      </div>
      {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
