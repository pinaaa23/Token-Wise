import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  clearCacheEntries,
  listCacheOverview,
} from "@/services/cache/cache-service";

export async function GET() {
  await connection();
  try {
    const overview = await listCacheOverview();
    return NextResponse.json({ ok: true, data: overview });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "cache_fetch_failed",
          message:
            error instanceof Error ? error.message : "Failed to load cache data",
        },
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope") === "expired" ? "expired" : "all";
    const removedCount = await clearCacheEntries(scope);

    return NextResponse.json({
      ok: true,
      data: { scope, removedCount },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "cache_clear_failed",
          message:
            error instanceof Error ? error.message : "Failed to clear cache",
        },
      },
      { status: 500 }
    );
  }
}
