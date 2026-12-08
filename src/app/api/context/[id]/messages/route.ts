import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { addContextMessageSchema } from "@/lib/validation";
import { addMessageToConversation } from "@/services/context/context-service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = addContextMessageSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message: parsed.error.issues[0]?.message ?? "Invalid message input",
          },
        },
        { status: 400 }
      );
    }

    const created = await addMessageToConversation(id, parsed.data);
    if (!created) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Conversation not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "context_add_message_failed",
          message:
            error instanceof Error ? error.message : "Failed to add message",
        },
      },
      { status: 500 }
    );
  }
}
