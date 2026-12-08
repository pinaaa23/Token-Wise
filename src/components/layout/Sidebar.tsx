"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Database,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  Sparkles,
  Terminal,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  group: "Core" | "Optimization" | "Observability";
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, group: "Core" },
  { label: "AI Workbench", href: "/workbench", icon: Terminal, group: "Core" },
  { label: "Prompt Optimizer", href: "/optimizer", icon: Sparkles, group: "Optimization" },
  { label: "Request Cache", href: "/cache", icon: Database, group: "Optimization" },
  { label: "Context Manager", href: "/context", icon: Layers, group: "Optimization" },
  { label: "API Providers", href: "/providers", icon: KeyRound, group: "Observability" },
  { label: "Request History", href: "/history", icon: History, group: "Observability" },
  { label: "Usage Analytics", href: "/analytics", icon: BarChart3, group: "Observability" },
];

const GROUPS: Array<NavItem["group"]> = ["Core", "Optimization", "Observability"];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-[#0a0f1a]">
      {/* Brand header */}
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-800/80 px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-600/15 text-blue-400">
          <Activity className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight text-slate-100">
            TokenWise
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
            AI Request Optimizer
          </div>
        </div>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {GROUPS.map((group) => (
          <div key={group}>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group}
            </div>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                        active
                          ? "border border-blue-500/25 bg-blue-500/10 text-blue-400"
                          : "border border-transparent text-slate-400 hover:bg-slate-800/40 hover:text-slate-200"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer gateway indicator */}
      <div className="border-t border-slate-800/80 px-4 py-3">
        <div className="rounded-lg border border-slate-800/90 bg-[#0e1420] px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">
              Gateway Endpoint
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
          </div>
          <code className="mt-1 block truncate font-mono text-[11px] text-slate-300">
            /v1/messages (SSE)
          </code>
        </div>
      </div>
    </aside>
  );
}
