import { NextResponse } from "next/server";
import { connection } from "next/server";
import { providerInputSchema } from "@/lib/validation";
import {
  createProvider,
  listProvidersWithQuota,
} from "@/services/providers/provider-service";

export async function GET() {
  await connection();
  try {
    const providers = await listProvidersWithQuota();
    return NextResponse.json({ ok: true, data: providers });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "providers_fetch_failed",
          message:
            error instanceof Error ? error.message : "Failed to load providers",
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = providerInputSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message: parsed.error.issues[0]?.message ?? "Invalid provider input",
          },
        },
        { status: 400 }
      );
    }

    const created = await createProvider(parsed.data);
    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "provider_create_failed",
          message:
            error instanceof Error ? error.message : "Failed to create provider",
        },
      },
      { status: 500 }
    );
  }
}
