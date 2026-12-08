import type { ApiProvider } from "@prisma/client";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import type { RollingWindowQuotaStatus, SafeProviderView } from "@/types";
import { testAnthropicConnection, type ConnectionTestResult } from "./anthropic-client";
import { computeRollingQuotaStatus, getProviderRollingQuota } from "./quota-service";

export interface CreateProviderInput {
  name: string;
  providerType: "anthropic" | "anthropic_compatible";
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  apiVersion: string;
  rpmLimit?: number | null;
  tpmLimit?: number | null;
  windowRequestLimit?: number | null;
  windowDurationSeconds?: number | null;
  isActive?: boolean;
}

export type UpdateProviderInput = Partial<CreateProviderInput>;

/** Explicitly strip encrypted key material before returning provider state to callers. */
export function toSafeProviderView(
  provider: ApiProvider,
  quota?: RollingWindowQuotaStatus
): SafeProviderView {
  return {
    id: provider.id,
    name: provider.name,
    providerType: provider.providerType,
    baseUrl: provider.baseUrl,
    keyPreview: provider.keyPreview,
    defaultModel: provider.defaultModel,
    apiVersion: provider.apiVersion,
    rpmLimit: provider.rpmLimit,
    tpmLimit: provider.tpmLimit,
    windowRequestLimit: provider.windowRequestLimit,
    windowDurationSeconds: provider.windowDurationSeconds,
    quota:
      quota ??
      computeRollingQuotaStatus({
        upstreamTimestampsInWindow: [],
        windowRequestLimit: provider.windowRequestLimit,
        windowDurationSeconds: provider.windowDurationSeconds,
      }),
    status: provider.status,
    lastTestedAt: provider.lastTestedAt ? provider.lastTestedAt.toISOString() : null,
    lastError: provider.lastError,
    isActive: provider.isActive,
    createdAt: provider.createdAt.toISOString(),
    updatedAt: provider.updatedAt.toISOString(),
  };
}

export async function listProvidersWithQuota(): Promise<SafeProviderView[]> {
  const providers = await prisma.apiProvider.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });

  const withQuota = await Promise.all(
    providers.map(async (provider) => {
      const quota = await getProviderRollingQuota({
        providerId: provider.id,
        windowRequestLimit: provider.windowRequestLimit,
        windowDurationSeconds: provider.windowDurationSeconds,
      });
      return toSafeProviderView(provider, quota);
    })
  );

  return withQuota;
}

export async function createProvider(
  input: CreateProviderInput
): Promise<SafeProviderView> {
  const encrypted = encryptSecret(input.apiKey);

  const created = await prisma.apiProvider.create({
    data: {
      name: input.name,
      providerType: input.providerType,
      baseUrl: input.baseUrl.replace(/\/+$/, ""),
      encryptedApiKey: encrypted.encryptedApiKey,
      keyIv: encrypted.keyIv,
      keyAuthTag: encrypted.keyAuthTag,
      keyPreview: encrypted.keyPreview,
      defaultModel: input.defaultModel,
      apiVersion: input.apiVersion,
      rpmLimit: input.rpmLimit ?? null,
      tpmLimit: input.tpmLimit ?? null,
      windowRequestLimit: input.windowRequestLimit ?? null,
      windowDurationSeconds: input.windowDurationSeconds ?? null,
      isActive: input.isActive ?? true,
    },
  });

  return toSafeProviderView(created);
}

export async function updateProvider(
  id: string,
  input: UpdateProviderInput
): Promise<SafeProviderView | null> {
  const existing = await prisma.apiProvider.findUnique({ where: { id } });
  if (!existing) return null;

  const encryptedUpdate = input.apiKey ? encryptSecret(input.apiKey) : null;

  const updated = await prisma.apiProvider.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.providerType !== undefined ? { providerType: input.providerType } : {}),
      ...(input.baseUrl !== undefined
        ? { baseUrl: input.baseUrl.replace(/\/+$/, "") }
        : {}),
      ...(encryptedUpdate
        ? {
            encryptedApiKey: encryptedUpdate.encryptedApiKey,
            keyIv: encryptedUpdate.keyIv,
            keyAuthTag: encryptedUpdate.keyAuthTag,
            keyPreview: encryptedUpdate.keyPreview,
            status: "untested",
            lastError: null,
          }
        : {}),
      ...(input.defaultModel !== undefined ? { defaultModel: input.defaultModel } : {}),
      ...(input.apiVersion !== undefined ? { apiVersion: input.apiVersion } : {}),
      ...(input.rpmLimit !== undefined ? { rpmLimit: input.rpmLimit } : {}),
      ...(input.tpmLimit !== undefined ? { tpmLimit: input.tpmLimit } : {}),
      ...(input.windowRequestLimit !== undefined
        ? { windowRequestLimit: input.windowRequestLimit }
        : {}),
      ...(input.windowDurationSeconds !== undefined
        ? { windowDurationSeconds: input.windowDurationSeconds }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });

  const quota = await getProviderRollingQuota({
    providerId: updated.id,
    windowRequestLimit: updated.windowRequestLimit,
    windowDurationSeconds: updated.windowDurationSeconds,
  });

  return toSafeProviderView(updated, quota);
}

export async function deleteProvider(id: string): Promise<boolean> {
  const existing = await prisma.apiProvider.findUnique({ where: { id } });
  if (!existing) return false;
  await prisma.apiProvider.delete({ where: { id } });
  return true;
}

/** Server-only helper to decrypt credentials when executing or testing a provider. */
export async function getDecryptedProviderCredentials(providerId?: string) {
  const provider = providerId
    ? await prisma.apiProvider.findUnique({ where: { id: providerId } })
    : await prisma.apiProvider.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
      });

  if (!provider) return null;

  const apiKey = decryptSecret({
    encryptedApiKey: provider.encryptedApiKey,
    keyIv: provider.keyIv,
    keyAuthTag: provider.keyAuthTag,
  });

  return { provider, apiKey };
}

export async function testProviderConnectionById(id: string): Promise<{
  provider: SafeProviderView;
  test: ConnectionTestResult;
} | null> {
  const credentials = await getDecryptedProviderCredentials(id);
  if (!credentials) return null;

  const testResult = await testAnthropicConnection({
    baseUrl: credentials.provider.baseUrl,
    apiKey: credentials.apiKey,
    apiVersion: credentials.provider.apiVersion,
    defaultModel: credentials.provider.defaultModel,
  });

  const updated = await prisma.apiProvider.update({
    where: { id },
    data: {
      status: testResult.ok ? "connected" : "error",
      lastTestedAt: new Date(),
      lastError: testResult.ok ? null : testResult.message,
    },
  });

  const quota = await getProviderRollingQuota({
    providerId: updated.id,
    windowRequestLimit: updated.windowRequestLimit,
    windowDurationSeconds: updated.windowDurationSeconds,
  });

  return {
    provider: toSafeProviderView(updated, quota),
    test: testResult,
  };
}
