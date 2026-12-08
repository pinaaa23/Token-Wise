import { NextResponse } from "next/server";
import { gatewayExecuteSchema } from "@/lib/validation";
import { executeGatewayRequest } from "@/services/gateway/gateway-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = gatewayExecuteSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message: parsed.error.issues[0]?.message ?? "Invalid request payload",
          },
        },
        { status: 400 }
      );
    }

    const outcome = await executeGatewayRequest({
      ...parsed.data,
      requestSource: "workbench",
    });

    if (!outcome.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: outcome.errorCode,
            message: outcome.errorMessage,
          },
          quota: outcome.quota,
          requestLogId: outcome.requestLogId,
        },
        { status: outcome.httpStatus }
      );
    }

    return NextResponse.json({ ok: true, data: outcome.result });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "gateway_execution_failed",
          message:
            error instanceof Error ? error.message : "Failed to execute request",
        },
      },
      { status: 500 }
    );
  }
}
