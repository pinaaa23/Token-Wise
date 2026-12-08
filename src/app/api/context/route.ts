import { NextResponse } from "next/server";
import { connection } from "next/server";
import { createConversationSchema } from "@/lib/validation";
import {
  createConversation,
  listConversations,
} from "@/services/context/context-service";

export async function GET() {
  await connection();
  try {
    const items = await listConversations();
    return NextResponse.json({ ok: true, data: items });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "context_list_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to load conversations",
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createConversationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "validation_error",
            message:
              parsed.error.issues[0]?.message ?? "Invalid conversation payload",
          },
        },
        { status: 400 }
      );
    }

    const created = await createConversation(parsed.data);
    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "context_create_failed",
          message:
            error instanceof Error
              ? error.message
              : "Failed to create conversation",
        },
      },
      { status: 500 }
    );
  }
}
