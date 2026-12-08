import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { testProviderConnectionById } from "@/services/providers/provider-service";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await testProviderConnectionById(id);

    if (!result) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "not_found", message: "Provider not found" },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "connection_test_failed",
          message:
            error instanceof Error ? error.message : "Connection test failed",
        },
      },
      { status: 500 }
    );
  }
}
