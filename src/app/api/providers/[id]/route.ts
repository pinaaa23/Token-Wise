import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { providerUpdateSchema } from "@/lib/validation";
import {
  deleteProvider,
  updateProvider,
} from "@/services/providers/provider-service";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = providerUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message: parsed.error.issues[0]?.message ?? "Invalid update payload",
          },
        },
        { status: 400 }
      );
    }

    const updated = await updateProvider(id, parsed.data);
    if (!updated) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Provider not found" },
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
          code: "provider_update_failed",
          message:
            error instanceof Error ? error.message : "Failed to update provider",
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
    const deleted = await deleteProvider(id);

    if (!deleted) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Provider not found" },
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
          code: "provider_delete_failed",
          message:
            error instanceof Error ? error.message : "Failed to delete provider",
        },
      },
      { status: 500 }
    );
  }
}
