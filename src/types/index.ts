export type NavSection =
  | "overview"
  | "workbench"
  | "optimizer"
  | "cache"
  | "context"
  | "providers"
  | "history"
  | "analytics";

export interface RollingWindowQuotaStatus {
  configured: boolean;
  windowRequestLimit: number | null;
  windowDurationSeconds: number | null;
  requestsUsed: number;
  requestsRemaining: number | null;
  utilizationPercent: number | null;
  isExhausted: boolean;
  nextSlotRecoveryAt: string | null;
}

export interface SafeProviderView {
  id: string;
  name: string;
  providerType: "anthropic" | "anthropic_compatible";
  baseUrl: string;
  keyPreview: string;
  defaultModel: string;
  apiVersion: string;
  rpmLimit: number | null;
  tpmLimit: number | null;
  windowRequestLimit: number | null;
  windowDurationSeconds: number | null;
  quota: RollingWindowQuotaStatus;
  status: "untested" | "connected" | "error";
  lastTestedAt: string | null;
  lastError: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayExecuteResult {
  requestLogId: string;
  providerId: string;
  providerName: string;
  model: string;
  status: "api_success" | "cache_hit" | "rate_limited" | "quota_blocked" | "error";
  responseText: string;
  inputTokens: number;
  outputTokens: number;
  tokensSavedCache: number;
  tokensSavedOptimizer: number;
  tokensSavedContext: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
  latencyMs: number;
  cacheBypassReason: string | null;
  quota: RollingWindowQuotaStatus;
}

export interface CacheSettingsView {
  id: string;
  cacheEnabled: boolean;
  defaultTtlSeconds: number;
  maxCacheTemperature: number;
  bypassRealtimeKeywords: boolean;
  customBypassPatterns: string[];
  updatedAt: string;
}

export interface CacheEntryView {
  id: string;
  cacheKey: string;
  providerId: string;
  providerName: string;
  modelId: string;
  promptPreview: string;
  responsePreview: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  hitCount: number;
  ttlSeconds: number;
  isExpired: boolean;
  expiresAt: string;
  lastHitAt: string | null;
  createdAt: string;
}

export interface RequestHistoryItemView {
  id: string;
  providerId: string;
  providerName: string;
  modelId: string;
  requestSource: "workbench" | "gateway_api";
  status: "api_success" | "cache_hit" | "rate_limited" | "quota_blocked" | "error";
  cacheBypassReason: string | null;
  rawPromptPreview: string;
  responseText: string | null;
  errorMessage: string | null;
  baselineInputTokens: number;
  actualInputTokens: number;
  actualOutputTokens: number;
  servedOutputTokens: number;
  tokensSavedOptimizer: number;
  tokensSavedContext: number;
  tokensSavedCache: number;
  actualCostUsd: number;
  avoidedCostUsd: number;
  latencyMs: number;
  createdAt: string;
}

export interface RequestHistoryDetailView extends RequestHistoryItemView {
  finalRequestPayload: Record<string, unknown>;
  rateLimitSnapshot: Record<string, unknown> | null;
  cacheEntryId: string | null;
}

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
}

export interface ApiErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}
