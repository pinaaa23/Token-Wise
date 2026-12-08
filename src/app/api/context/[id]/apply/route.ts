import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { applyContextPruningSchema } from "@/lib/validation";
import { applyContextPruning } from "@/services/context/context-service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = applyContextPruningSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message:
              parsed.error.issues[0]?.message ?? "Invalid pruning payload",
          },
        },
        { status: 400 }
      );
    }

    const updated = await applyContextPruning(id, parsed.data);
    if (!updated) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Conversation not found" },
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
          code: "context_apply_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to apply context pruning",
        },
      },
      { status: 500 }
    );
  }
}
