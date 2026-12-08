import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getRequestHistoryDetail } from "@/services/history/history-service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const detail = await getRequestHistoryDetail(id);

    if (!detail) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Request log not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: detail });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "history_detail_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to load request detail",
        },
      },
      { status: 500 }
    );
  }
}
