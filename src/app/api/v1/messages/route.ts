import { NextResponse } from "next/server";
import { anthropicMessagesApiSchema } from "@/lib/validation";
import {
  executeGatewayRequest,
  executeGatewayStreamRequest,
  type ExecuteGatewayInput,
} from "@/services/gateway/gateway-service";
import type {
  AnthropicContentBlock,
  AnthropicMessageParam,
  AnthropicSystemPrompt,
} from "@/services/providers/anthropic-client";

const KNOWN_KEYS = new Set([
  "model",
  "max_tokens",
  "system",
  "messages",
  "temperature",
  "top_p",
  "stream",
  "tools",
  "tool_choice",
  "stop_sequences",
  "thinking",
  "metadata",
]);

function extractExtraFields(raw: Record<string, unknown>): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!KNOWN_KEYS.has(key)) {
      extra[key] = val;
    }
  }
  return extra;
}

/**
 * Anthropic-compatible Messages Gateway (`POST /api/v1/messages` & `/v1/messages`).
 * Supports both JSON and SSE streaming (`stream: true`) plus tool calling for Claude Code.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = anthropicMessagesApiSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          type: "error",
          error: {
            type: "invalid_request_error",
            message:
              parsed.error.issues[0]?.message ?? "Invalid Anthropic Messages request",
          },
        },
        { status: 400 }
      );
    }

    const providerId = request.headers.get("x-tokenwise-provider-id") ?? undefined;
    const forceFresh = request.headers.get("x-tokenwise-force-fresh") === "true";
    const anthropicBeta = request.headers.get("anthropic-beta");

    const gatewayInput: ExecuteGatewayInput = {
      providerId,
      model: parsed.data.model,
      maxTokens: parsed.data.max_tokens,
      systemPrompt: parsed.data.system as AnthropicSystemPrompt | undefined,
      messages: parsed.data.messages as AnthropicMessageParam[],
      temperature: parsed.data.temperature,
      topP: parsed.data.top_p,
      tools: parsed.data.tools as AnthropicContentBlock[] | undefined,
      toolChoice: parsed.data.tool_choice,
      stopSequences: parsed.data.stop_sequences,
      thinking: parsed.data.thinking,
      metadata: parsed.data.metadata,
      anthropicBeta,
      extraFields: extractExtraFields(body),
      forceFresh,
      requestSource: "gateway_api",
    };

    if (parsed.data.stream) {
      const streamOutcome = await executeGatewayStreamRequest(gatewayInput);

      if (!streamOutcome.ok) {
        return NextResponse.json(
          {
            type: "error",
            error: {
              type: streamOutcome.errorCode,
              message: streamOutcome.errorMessage,
            },
          },
          {
            status: streamOutcome.httpStatus,
            headers: {
              ...(streamOutcome.quota?.requestsRemaining !== null &&
              streamOutcome.quota?.requestsRemaining !== undefined
                ? {
                    "x-tokenwise-quota-remaining": String(
                      streamOutcome.quota.requestsRemaining
                    ),
                  }
                : {}),
            },
          }
        );
      }

      return new Response(streamOutcome.stream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-tokenwise-cache": streamOutcome.cacheStatus,
          ...(streamOutcome.quotaRemaining !== null
            ? {
                "x-tokenwise-quota-remaining": String(
                  streamOutcome.quotaRemaining
                ),
              }
            : {}),
        },
      });
    }

    const outcome = await executeGatewayRequest(gatewayInput);

    if (!outcome.ok) {
      return NextResponse.json(
        {
          type: "error",
          error: {
            type: outcome.errorCode,
            message: outcome.errorMessage,
          },
        },
        {
          status: outcome.httpStatus,
          headers: {
            ...(outcome.quota?.requestsRemaining !== null &&
            outcome.quota?.requestsRemaining !== undefined
              ? {
                  "x-tokenwise-quota-remaining": String(
                    outcome.quota.requestsRemaining
                  ),
                }
              : {}),
          },
        }
      );
    }

    return NextResponse.json(outcome.rawAnthropicResponse, {
      status: 200,
      headers: {
        "x-tokenwise-request-id": outcome.result.requestLogId,
        "x-tokenwise-status": outcome.result.status,
        "x-tokenwise-cache":
          outcome.result.status === "cache_hit"
            ? "HIT"
            : outcome.result.cacheBypassReason === "cache_miss"
              ? "MISS"
              : "BYPASS",
        "x-tokenwise-tokens-saved": String(outcome.result.tokensSavedCache),
        "x-tokenwise-cost-usd": String(outcome.result.actualCostUsd),
        ...(outcome.result.quota.requestsRemaining !== null
          ? {
              "x-tokenwise-quota-remaining": String(
                outcome.result.quota.requestsRemaining
              ),
            }
          : {}),
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        type: "error",
        error: {
          type: "api_error",
          message:
            error instanceof Error ? error.message : "Gateway internal error",
        },
      },
      { status: 500 }
    );
  }
}
