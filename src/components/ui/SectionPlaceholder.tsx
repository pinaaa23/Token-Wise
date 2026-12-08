import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";

interface SectionPlaceholderProps {
  icon: LucideIcon;
  title: string;
  description: string;
  phaseLabel: string;
  plannedCapabilities: string[];
}

export function SectionPlaceholder({
  icon,
  title,
  description,
  phaseLabel,
  plannedCapabilities,
}: SectionPlaceholderProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <Badge variant="info">{phaseLabel}</Badge>
        </CardHeader>
        <CardContent className="space-y-6">
          <EmptyState
            icon={icon}
            title={`${title} siap diimplementasikan`}
            description="Fondasi UI Shell, skema PostgreSQL, dan service layer untuk modul ini sudah disiapkan pada arsitektur Fase 1."
            action={
              <Link
                href="/"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#141c2b] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1a2436]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Kembali ke Dashboard</span>
              </Link>
            }
          />

          <div className="rounded-xl border border-slate-800/80 bg-[#0b101b] p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cakupan Implementasi Modul
            </h4>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plannedCapabilities.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2 text-xs text-slate-300"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
