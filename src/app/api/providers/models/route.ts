import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { DEFAULT_MODEL_PRICING } from "@/lib/pricing";

export async function GET() {
  await connection();
  try {
    const dbModels = await prisma.modelConfig.findMany({
      where: { isEnabled: true },
      orderBy: { displayName: "asc" },
    });

    if (dbModels.length > 0) {
      return NextResponse.json({
        ok: true,
        data: dbModels.map((m) => ({
          id: m.id,
          providerId: m.providerId,
          modelId: m.modelId,
          displayName: m.displayName,
          contextWindow: m.contextWindow,
          maxOutputTokens: m.maxOutputTokens,
          inputCostPerMtok: Number(m.inputCostPerMtok),
          outputCostPerMtok: Number(m.outputCostPerMtok),
          supportsCountTokens: m.supportsCountTokens,
        })),
      });
    }
  } catch {
    // Fall back to static pricing catalog if database is not yet migrated/reachable.
  }

  return NextResponse.json({
    ok: true,
    data: Object.values(DEFAULT_MODEL_PRICING).map((m) => ({
      id: m.modelId,
      providerId: null,
      ...m,
    })),
  });
}
