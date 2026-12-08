import type { RequestStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { listRequestHistory } from "@/services/history/history-service";

const VALID_STATUSES = new Set<string>([
  "all",
  "api_success",
  "cache_hit",
  "rate_limited",
  "quota_blocked",
  "error",
]);

export async function GET(request: Request) {
  await connection();
  try {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageSize = Number(url.searchParams.get("pageSize") ?? "25");
    const statusParam = url.searchParams.get("status") ?? "all";
    const providerId = url.searchParams.get("providerId") ?? undefined;
    const search = url.searchParams.get("search") ?? undefined;

    const status = VALID_STATUSES.has(statusParam)
      ? (statusParam as RequestStatus | "all")
      : "all";

    const data = await listRequestHistory({
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 25,
      status,
      providerId,
      search,
    });

    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "history_fetch_failed",
          message:
            error instanceof Error ? error.message : "Failed to load history",
        },
      },
      { status: 500 }
    );
  }
}
