export type AnthropicContentBlock = Record<string, unknown>;

export interface AnthropicMessageParam {
  role: "user" | "assistant";
  content: string | AnthropicContentBlock[];
}

export type AnthropicSystemPrompt = string | AnthropicContentBlock[];

export interface AnthropicRequestPayload {
  model: string;
  max_tokens: number;
  system?: AnthropicSystemPrompt;
  messages: AnthropicMessageParam[];
  temperature?: number;
  top_p?: number;
  stream?: boolean;
  tools?: AnthropicContentBlock[];
  tool_choice?: Record<string, unknown>;
  stop_sequences?: string[];
  thinking?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  extraFields?: Record<string, unknown>;
}

export interface RateLimitHeadersSnapshot {
  requestsLimit: string | null;
  requestsRemaining: string | null;
  requestsReset: string | null;
  tokensLimit: string | null;
  tokensRemaining: string | null;
  tokensReset: string | null;
  retryAfterSeconds: number | null;
}

export interface AnthropicSuccessResult {
  ok: true;
  httpStatus: number;
  latencyMs: number;
  responseId: string;
  model: string;
  responseText: string;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  rawResponse: Record<string, unknown>;
  rateLimits: RateLimitHeadersSnapshot;
}

export interface AnthropicErrorResult {
  ok: false;
  httpStatus: number;
  latencyMs: number;
  errorCode: string;
  errorMessage: string;
  isRateLimited: boolean;
  rateLimits: RateLimitHeadersSnapshot;
}

export type AnthropicCallResult = AnthropicSuccessResult | AnthropicErrorResult;

export type AnthropicStreamOpenResult =
  | {
      ok: true;
      httpStatus: number;
      body: ReadableStream<Uint8Array>;
      rateLimits: RateLimitHeadersSnapshot;
      startedAt: number;
    }
  | AnthropicErrorResult;

export interface ConnectionTestResult {
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  methodUsed: "models_endpoint" | "minimal_message" | "network";
  message: string;
  rateLimits: RateLimitHeadersSnapshot;
}

/** Build a normalized Anthropic endpoint URL regardless of whether baseUrl ends with /v1. */
export function buildAnthropicEndpoint(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  if (cleanBase.endsWith("/v1") && cleanPath.startsWith("/v1/")) {
    return `${cleanBase}${cleanPath.slice(3)}`;
  }
  return `${cleanBase}${cleanPath}`;
}

export function extractRateLimitHeaders(headers: Headers): RateLimitHeadersSnapshot {
  const retryAfterRaw = headers.get("retry-after");
  const retryAfterParsed = retryAfterRaw ? Number(retryAfterRaw) : NaN;

  return {
    requestsLimit: headers.get("anthropic-ratelimit-requests-limit"),
    requestsRemaining: headers.get("anthropic-ratelimit-requests-remaining"),
    requestsReset: headers.get("anthropic-ratelimit-requests-reset"),
    tokensLimit: headers.get("anthropic-ratelimit-tokens-limit"),
    tokensRemaining: headers.get("anthropic-ratelimit-tokens-remaining"),
    tokensReset: headers.get("anthropic-ratelimit-tokens-reset"),
    retryAfterSeconds: Number.isFinite(retryAfterParsed) ? retryAfterParsed : null,
  };
}

/** Extract readable text from string or structured Anthropic content blocks. */
export function flattenAnthropicContentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .map((block) => {
      if (!block || typeof block !== "object") return "";
      const record = block as Record<string, unknown>;
      if (typeof record.text === "string") return record.text;
      if (record.type === "tool_use") {
        return `[tool_use:${String(record.name ?? "tool")}]`;
      }
      if (record.type === "tool_result") {
        return `[tool_result:${flattenAnthropicContentToText(record.content)}]`;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function buildAnthropicBody(payload: AnthropicRequestPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ...(payload.extraFields ?? {}),
    model: payload.model,
    max_tokens: payload.max_tokens,
    messages: payload.messages,
  };

  if (typeof payload.system === "string") {
    if (payload.system.trim()) body.system = payload.system;
  } else if (Array.isArray(payload.system) && payload.system.length > 0) {
    body.system = payload.system;
  }

  if (typeof payload.temperature === "number") body.temperature = payload.temperature;
  if (typeof payload.top_p === "number") body.top_p = payload.top_p;
  if (typeof payload.stream === "boolean") body.stream = payload.stream;
  if (payload.tools && payload.tools.length > 0) body.tools = payload.tools;
  if (payload.tool_choice) body.tool_choice = payload.tool_choice;
  if (payload.stop_sequences && payload.stop_sequences.length > 0) {
    body.stop_sequences = payload.stop_sequences;
  }
  if (payload.thinking) body.thinking = payload.thinking;
  if (payload.metadata) body.metadata = payload.metadata;

  return body;
}

function extractUpstreamErrorMessage(payload: unknown, fallbackStatus: number): {
  code: string;
  message: string;
} {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (record.error && typeof record.error === "object") {
      const errObj = record.error as Record<string, unknown>;
      return {
        code: typeof errObj.type === "string" ? errObj.type : `http_${fallbackStatus}`,
        message:
          typeof errObj.message === "string"
            ? errObj.message
            : `Upstream returned HTTP ${fallbackStatus}`,
      };
    }
    if (typeof record.message === "string") {
      return { code: `http_${fallbackStatus}`, message: record.message };
    }
  }
  return {
    code: `http_${fallbackStatus}`,
    message: `Upstream returned HTTP ${fallbackStatus}`,
  };
}

export async function sendAnthropicMessage(params: {
  baseUrl: string;
  apiKey: string;
  apiVersion: string;
  anthropicBeta?: string | null;
  payload: AnthropicRequestPayload;
  fetchImpl?: typeof fetch;
}): Promise<AnthropicCallResult> {
  const fetcher = params.fetchImpl ?? fetch;
  const endpoint = buildAnthropicEndpoint(params.baseUrl, "/v1/messages");
  const startedAt = Date.now();
  const body = buildAnthropicBody({ ...params.payload, stream: false });

  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": params.apiKey,
        "anthropic-version": params.apiVersion,
        ...(params.anthropicBeta ? { "anthropic-beta": params.anthropicBeta } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });

    const latencyMs = Date.now() - startedAt;
    const rateLimits = extractRateLimitHeaders(response.headers);
    const json = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (!response.ok || !json) {
      const parsedError = extractUpstreamErrorMessage(json, response.status);
      return {
        ok: false,
        httpStatus: response.status,
        latencyMs,
        errorCode: parsedError.code,
        errorMessage: parsedError.message,
        isRateLimited: response.status === 429,
        rateLimits,
      };
    }

    const usage = (json.usage ?? {}) as Record<string, unknown>;
    const inputTokens =
      typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
    const outputTokens =
      typeof usage.output_tokens === "number" ? usage.output_tokens : 0;

    return {
      ok: true,
      httpStatus: response.status,
      latencyMs,
      responseId: typeof json.id === "string" ? json.id : "",
      model: typeof json.model === "string" ? json.model : params.payload.model,
      responseText: flattenAnthropicContentToText(json.content),
      stopReason: typeof json.stop_reason === "string" ? json.stop_reason : null,
      inputTokens,
      outputTokens,
      rawResponse: json,
      rateLimits,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: 0,
      latencyMs: Date.now() - startedAt,
      errorCode: "network_error",
      errorMessage:
        error instanceof Error ? error.message : "Failed to reach upstream API",
      isRateLimited: false,
      rateLimits: extractRateLimitHeaders(new Headers()),
    };
  }
}

/**
 * Open an SSE streaming connection to an Anthropic-compatible /v1/messages endpoint.
 */
export async function openAnthropicStream(params: {
  baseUrl: string;
  apiKey: string;
  apiVersion: string;
  anthropicBeta?: string | null;
  payload: AnthropicRequestPayload;
  fetchImpl?: typeof fetch;
}): Promise<AnthropicStreamOpenResult> {
  const fetcher = params.fetchImpl ?? fetch;
  const endpoint = buildAnthropicEndpoint(params.baseUrl, "/v1/messages");
  const startedAt = Date.now();
  const body = buildAnthropicBody({ ...params.payload, stream: true });

  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        "x-api-key": params.apiKey,
        "anthropic-version": params.apiVersion,
        ...(params.anthropicBeta ? { "anthropic-beta": params.anthropicBeta } : {}),
      },
      body: JSON.stringify(body),
    });

    const rateLimits = extractRateLimitHeaders(response.headers);

    if (!response.ok || !response.body) {
      const errJson = await response.json().catch(() => null);
      const parsedError = extractUpstreamErrorMessage(errJson, response.status);
      return {
        ok: false,
        httpStatus: response.status,
        latencyMs: Date.now() - startedAt,
        errorCode: parsedError.code,
        errorMessage: parsedError.message,
        isRateLimited: response.status === 429,
        rateLimits,
      };
    }

    return {
      ok: true,
      httpStatus: response.status,
      body: response.body,
      rateLimits,
      startedAt,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: 0,
      latencyMs: Date.now() - startedAt,
      errorCode: "network_error",
      errorMessage:
        error instanceof Error ? error.message : "Failed to open upstream SSE stream",
      isRateLimited: false,
      rateLimits: extractRateLimitHeaders(new Headers()),
    };
  }
}

export async function forwardAnthropicCountTokens(params: {
  baseUrl: string;
  apiKey: string;
  apiVersion: string;
  anthropicBeta?: string | null;
  body: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; inputTokens: number } | { ok: false; status: number }> {
  const fetcher = params.fetchImpl ?? fetch;
  const endpoint = buildAnthropicEndpoint(
    params.baseUrl,
    "/v1/messages/count_tokens"
  );

  try {
    const res = await fetcher(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": params.apiKey,
        "anthropic-version": params.apiVersion,
        ...(params.anthropicBeta ? { "anthropic-beta": params.anthropicBeta } : {}),
      },
      body: JSON.stringify(params.body),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) return { ok: false, status: res.status };
    const json = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (json && typeof json.input_tokens === "number") {
      return { ok: true, inputTokens: json.input_tokens };
    }
    return { ok: false, status: 502 };
  } catch {
    return { ok: false, status: 502 };
  }
}

export async function testAnthropicConnection(params: {
  baseUrl: string;
  apiKey: string;
  apiVersion: string;
  defaultModel: string;
  fetchImpl?: typeof fetch;
}): Promise<ConnectionTestResult> {
  const fetcher = params.fetchImpl ?? fetch;
  const modelsUrl = buildAnthropicEndpoint(params.baseUrl, "/v1/models");
  const startedAt = Date.now();

  try {
    const modelsRes = await fetcher(modelsUrl, {
      method: "GET",
      headers: {
        "x-api-key": params.apiKey,
        "anthropic-version": params.apiVersion,
      },
      signal: AbortSignal.timeout(15_000),
    });

    const latencyMs = Date.now() - startedAt;
    const rateLimits = extractRateLimitHeaders(modelsRes.headers);

    if (modelsRes.ok) {
      return {
        ok: true,
        httpStatus: modelsRes.status,
        latencyMs,
        methodUsed: "models_endpoint",
        message: "Connected successfully via /v1/models",
        rateLimits,
      };
    }

    if (modelsRes.status === 404 || modelsRes.status === 405) {
      const msgResult = await sendAnthropicMessage({
        baseUrl: params.baseUrl,
        apiKey: params.apiKey,
        apiVersion: params.apiVersion,
        payload: {
          model: params.defaultModel,
          max_tokens: 1,
          messages: [{ role: "user", content: "ping" }],
        },
        fetchImpl: fetcher,
      });

      return {
        ok: msgResult.ok,
        httpStatus: msgResult.httpStatus,
        latencyMs: msgResult.latencyMs,
        methodUsed: "minimal_message",
        message: msgResult.ok
          ? "Connected successfully via /v1/messages"
          : msgResult.errorMessage,
        rateLimits: msgResult.rateLimits,
      };
    }

    const errPayload = await modelsRes.json().catch(() => null);
    const parsedErr = extractUpstreamErrorMessage(errPayload, modelsRes.status);

    return {
      ok: false,
      httpStatus: modelsRes.status,
      latencyMs,
      methodUsed: "models_endpoint",
      message: parsedErr.message,
      rateLimits,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: 0,
      latencyMs: Date.now() - startedAt,
      methodUsed: "network",
      message:
        error instanceof Error ? error.message : "Network error testing connection",
      rateLimits: extractRateLimitHeaders(new Headers()),
    };
  }
}
