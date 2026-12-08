import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  deleteConversation,
  getConversationDetail,
} from "@/services/context/context-service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const detail = await getConversationDetail(id);
    if (!detail) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Conversation not found" },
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
          code: "context_detail_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to load conversation",
        },
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const deleted = await deleteConversation(id);
    if (!deleted) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Conversation not found" },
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
          code: "context_delete_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to delete conversation",
        },
      },
      { status: 500 }
    );
  }
}
