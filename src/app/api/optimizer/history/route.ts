import { NextResponse } from "next/server";
import { connection } from "next/server";
import { listRecentOptimizations } from "@/services/optimizer/optimizer-service";

export async function GET() {
  await connection();
  try {
    const items = await listRecentOptimizations(20);
    return NextResponse.json({ ok: true, data: items });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "optimizer_history_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to load optimization history",
        },
      },
      { status: 500 }
    );
  }
}
