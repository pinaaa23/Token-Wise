import { NextResponse } from "next/server";
import { cacheSettingsSchema } from "@/lib/validation";
import { updateCacheSettings } from "@/services/cache/cache-service";

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = cacheSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message:
              parsed.error.issues[0]?.message ?? "Invalid cache settings",
          },
        },
        { status: 400 }
      );
    }

    const updated = await updateCacheSettings(parsed.data);
    return NextResponse.json({ ok: true, data: updated });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "cache_settings_update_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to update cache settings",
        },
      },
      { status: 500 }
    );
  }
}
