export interface ParsedStreamTelemetry {
  responseId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  stopReason: string | null;
  responseText: string;
}

/**
 * Incrementally parses Anthropic SSE chunks (`event:` / `data:` lines) without
 * blocking or altering the byte stream forwarded to the client.
 */
export class AnthropicSseAccumulator {
  private buffer = "";
  private responseId = "";
  private model = "";
  private inputTokens = 0;
  private outputTokens = 0;
  private cacheCreationInputTokens = 0;
  private cacheReadInputTokens = 0;
  private stopReason: string | null = null;
  private textParts: string[] = [];

  constructor(fallbackModel: string) {
    this.model = fallbackModel;
  }

  feed(chunkText: string) {
    this.buffer += chunkText.replace(/\r\n/g, "\n");
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const rawData = line.slice(5).trim();
      if (!rawData || rawData === "[DONE]") continue;

      try {
        const event = JSON.parse(rawData) as Record<string, unknown>;
        this.processEvent(event);
      } catch {
        // Ignore partial or non-JSON SSE keep-alive lines.
      }
    }
  }

  private processEvent(event: Record<string, unknown>) {
    const type = event.type;

    if (type === "message_start" && event.message && typeof event.message === "object") {
      const msg = event.message as Record<string, unknown>;
      if (typeof msg.id === "string") this.responseId = msg.id;
      if (typeof msg.model === "string") this.model = msg.model;
      if (msg.usage && typeof msg.usage === "object") {
        const usage = msg.usage as Record<string, unknown>;
        if (typeof usage.input_tokens === "number") {
          this.inputTokens = usage.input_tokens;
        }
        if (typeof usage.output_tokens === "number") {
          this.outputTokens = usage.output_tokens;
        }
        if (typeof usage.cache_creation_input_tokens === "number") {
          this.cacheCreationInputTokens = usage.cache_creation_input_tokens;
        }
        if (typeof usage.cache_read_input_tokens === "number") {
          this.cacheReadInputTokens = usage.cache_read_input_tokens;
        }
      }
      return;
    }

    if (
      type === "content_block_delta" &&
      event.delta &&
      typeof event.delta === "object"
    ) {
      const delta = event.delta as Record<string, unknown>;
      if (delta.type === "text_delta" && typeof delta.text === "string") {
        this.textParts.push(delta.text);
      }
      return;
    }

    if (type === "message_delta") {
      if (event.delta && typeof event.delta === "object") {
        const delta = event.delta as Record<string, unknown>;
        if (typeof delta.stop_reason === "string") {
          this.stopReason = delta.stop_reason;
        }
      }
      if (event.usage && typeof event.usage === "object") {
        const usage = event.usage as Record<string, unknown>;
        if (typeof usage.output_tokens === "number") {
          this.outputTokens = usage.output_tokens;
        }
      }
    }
  }

  finalize(): ParsedStreamTelemetry {
    if (this.buffer.trim()) {
      this.feed("\n");
    }
    return {
      responseId: this.responseId,
      model: this.model,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      cacheCreationInputTokens: this.cacheCreationInputTokens,
      cacheReadInputTokens: this.cacheReadInputTokens,
      stopReason: this.stopReason,
      responseText: this.textParts.join(""),
    };
  }
}

function formatSseFrame(event: string, data: Record<string, unknown>): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Replay a cached non-tool text response as an Anthropic-compliant SSE stream
 * so streaming clients (like Claude Code) receive cached hits transparently.
 */
export function createCachedAnthropicSseStream(params: {
  responseId: string;
  model: string;
  responseText: string;
  inputTokens: number;
  outputTokens: number;
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const frames = [
        formatSseFrame("message_start", {
          type: "message_start",
          message: {
            id: params.responseId,
            type: "message",
            role: "assistant",
            model: params.model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: {
              input_tokens: params.inputTokens,
              output_tokens: 1,
            },
          },
        }),
        formatSseFrame("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: {
            type: "text",
            text: "",
          },
        }),
        formatSseFrame("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: {
            type: "text_delta",
            text: params.responseText,
          },
        }),
        formatSseFrame("content_block_stop", {
          type: "content_block_stop",
          index: 0,
        }),
        formatSseFrame("message_delta", {
          type: "message_delta",
          delta: {
            stop_reason: "end_turn",
            stop_sequence: null,
          },
          usage: {
            output_tokens: params.outputTokens,
          },
        }),
        formatSseFrame("message_stop", {
          type: "message_stop",
        }),
      ];

      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
}
