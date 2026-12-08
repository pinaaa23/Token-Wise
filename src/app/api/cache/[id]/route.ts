import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { deleteCacheEntryById } from "@/services/cache/cache-service";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const deleted = await deleteCacheEntryById(id);

    if (!deleted) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Cache entry not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: { deleted: true, id } });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "cache_delete_failed",
          message:
            error instanceof Error ? error.message : "Failed to delete cache entry",
        },
      },
      { status: 500 }
    );
  }
}
