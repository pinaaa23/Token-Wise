import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  getAnalyticsDashboardData,
  type AnalyticsRange,
} from "@/services/analytics/analytics-service";

export async function GET(request: Request) {
  await connection();
  try {
    const url = new URL(request.url);
    const rangeParam = url.searchParams.get("range");
    const range: AnalyticsRange =
      rangeParam === "7d" || rangeParam === "90d" ? rangeParam : "30d";

    const data = await getAnalyticsDashboardData(range);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "analytics_fetch_failed",
          message:
            error instanceof Error ? error.message : "Failed to load analytics",
        },
      },
      { status: 500 }
    );
  }
}
