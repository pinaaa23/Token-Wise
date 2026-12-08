import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();
  const encryptionConfigured = /^[0-9a-fA-F]{64}$/.test(
    (process.env.TOKENWISE_ENCRYPTION_KEY ?? "").trim()
  );

  let databaseStatus: "connected" | "unreachable" = "unreachable";
  let databaseMessage: string | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseStatus = "connected";
  } catch (error) {
    databaseMessage =
      error instanceof Error ? error.message : "Database connection failed";
  }

  const healthy = encryptionConfigured && databaseStatus === "connected";

  return NextResponse.json(
    {
      ok: healthy,
      service: "tokenwise",
      checks: {
        encryptionConfigured,
        database: databaseStatus,
        ...(databaseMessage ? { databaseError: "Connection unavailable" } : {}),
      },
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
