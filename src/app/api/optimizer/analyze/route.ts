import { NextResponse } from "next/server";
import { optimizerAnalyzeSchema } from "@/lib/validation";
import { analyzeAndOptionallySaveOptimization } from "@/services/optimizer/optimizer-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = optimizerAnalyzeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message: parsed.error.issues[0]?.message ?? "Invalid prompt payload",
          },
        },
        { status: 400 }
      );
    }

    const result = await analyzeAndOptionallySaveOptimization(parsed.data);
    return NextResponse.json({ ok: true, data: result });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "optimizer_failed",
          message:
            error instanceof Error ? error.message : "Failed to analyze prompt",
        },
      },
      { status: 500 }
    );
  }
}
