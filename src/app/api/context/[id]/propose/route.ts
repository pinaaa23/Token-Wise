import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { proposePruningForConversation } from "@/services/context/context-service";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const proposal = await proposePruningForConversation(id);
    if (!proposal) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Conversation not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: proposal });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "context_propose_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to generate pruning proposal",
        },
      },
      { status: 500 }
    );
  }
}
