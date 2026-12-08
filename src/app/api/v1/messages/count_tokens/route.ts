import { NextResponse } from "next/server";
import { estimateTextTokens } from "@/lib/tokenizer";
import { anthropicCountTokensSchema } from "@/lib/validation";
import {
  flattenAnthropicContentToText,
  forwardAnthropicCountTokens,
} from "@/services/providers/anthropic-client";
import { getDecryptedProviderCredentials } from "@/services/providers/provider-service";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = anthropicCountTokensSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message:
              parsed.error.issues[0]?.message ?? "Invalid count_tokens request",
          },
        },
        { status: 400 }
      );
    }

    const providerId = request.headers.get("x-tokenwise-provider-id") ?? undefined;
    const credentials = await getDecryptedProviderCredentials(providerId);

    if (credentials) {
      const upstream = await forwardAnthropicCountTokens({
        baseUrl: credentials.provider.baseUrl,
        apiKey: credentials.apiKey,
        apiVersion: credentials.provider.apiVersion,
        anthropicBeta: request.headers.get("anthropic-beta"),
        body,
      });
      if (upstream.ok) {
        return NextResponse.json({ input_tokens: upstream.inputTokens });
      }
    }

    // Local deterministic fallback if upstream count_tokens is unavailable.
    const textChunks = [
      flattenAnthropicContentToText(parsed.data.system),
      ...parsed.data.messages.map((m) =>
        flattenAnthropicContentToText(m.content)
      ),
      parsed.data.tools ? JSON.stringify(parsed.data.tools) : "",
    ].join("\n");

    return NextResponse.json({
      input_tokens: estimateTextTokens(textChunks),
    });
  } catch (error) {
    return NextResponse.json(
      {
        type: "error",
        error: {
          type: "api_error",
          message:
            error instanceof Error ? error.message : "Failed to count tokens",
        },
      },
      { status: 500 }
    );
  }
}
