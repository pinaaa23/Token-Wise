import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { toggleMessagePin } from "@/services/context/context-service";

const pinSchema = z.object({ isPinned: z.boolean() });

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ messageId: string }> }
) {
  try {
    const { messageId } = await params;
    const body = await request.json();
    const parsed = pinSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "validation_error", message: "isPinned boolean required" },
        },
        { status: 400 }
      );
    }

    const updated = await toggleMessagePin(messageId, parsed.data.isPinned);
    if (!updated) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Message not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: updated });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "pin_update_failed",
          message:
            error instanceof Error ? error.message : "Failed to update pin state",
        },
      },
      { status: 500 }
    );
  }
}
