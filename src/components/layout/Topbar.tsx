"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  "/": {
    title: "Dashboard Overview",
    subtitle: "Token efficiency, cache hit ratio, and request cost telemetry",
  },
  "/workbench": {
    title: "AI Workbench",
    subtitle: "Test optimization, context pruning, and caching before sending upstream",
  },
  "/optimizer": {
    title: "Smart Prompt Optimizer",
    subtitle: "Inspect redundant instructions and measure token savings without losing intent",
  },
  "/cache": {
    title: "Intelligent Request Cache",
    subtitle: "Manage cached responses, TTL expiration, and real-time bypass rules",
  },
  "/context": {
    title: "Context Manager",
    subtitle: "Control conversation token budgets, pinned instructions, and safe pruning",
  },
  "/providers": {
    title: "API Providers",
    subtitle: "Configure Anthropic and compatible API endpoints with encrypted keys",
  },
  "/history": {
    title: "Request History",
    subtitle: "Audit every API execution, cache hit, token count, and latency",
  },
  "/analytics": {
    title: "Usage Analytics",
    subtitle: "Analyze daily and monthly token consumption and avoided costs",
  },
};

interface HealthStatus {
  ok: boolean;
  database: "connected" | "unreachable" | "checking";
}

export function Topbar() {
  const pathname = usePathname();
  const meta = PAGE_TITLES[pathname] ?? PAGE_TITLES["/"];
  const [health, setHealth] = useState<HealthStatus>({
    ok: false,
    database: "checking",
  });

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        setHealth({
          ok: Boolean(json.ok),
          database: json.checks?.database === "connected" ? "connected" : "unreachable",
        });
      })
      .catch(() => {
        if (!active) return;
        setHealth({ ok: false, database: "unreachable" });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#0a0f1a]/80 px-6 backdrop-blur-sm">
      <div className="min-w-0">
        <h1 className="truncate text-sm font-semibold text-slate-100">
          {meta.title}
        </h1>
        <p className="truncate text-xs text-slate-400">{meta.subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        <Badge
          variant={
            health.database === "connected"
              ? "success"
              : health.database === "checking"
                ? "neutral"
                : "warning"
          }
        >
          <ShieldCheck className="h-3 w-3" />
          <span>
            {health.database === "connected"
              ? "PostgreSQL Connected"
              : health.database === "checking"
                ? "Checking DB..."
                : "DB Offline (Run Docker)"}
          </span>
        </Badge>

        <Link
          href="/workbench"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-500"
        >
          <span>Open Workbench</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </header>
  );
}
