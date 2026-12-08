import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_ANTHROPIC_MODELS = [
  {
    modelId: "claude-opus-4-1-20250805",
    displayName: "Claude Opus 4.1",
    contextWindow: 200000,
    maxOutputTokens: 32000,
    inputCostPerMtok: "15.0000",
    outputCostPerMtok: "75.0000",
    supportsCountTokens: true,
  },
  {
    modelId: "claude-sonnet-4-20250514",
    displayName: "Claude Sonnet 4",
    contextWindow: 200000,
    maxOutputTokens: 64000,
    inputCostPerMtok: "3.0000",
    outputCostPerMtok: "15.0000",
    supportsCountTokens: true,
  },
  {
    modelId: "claude-3-7-sonnet-20250219",
    displayName: "Claude 3.7 Sonnet",
    contextWindow: 200000,
    maxOutputTokens: 64000,
    inputCostPerMtok: "3.0000",
    outputCostPerMtok: "15.0000",
    supportsCountTokens: true,
  },
  {
    modelId: "claude-3-5-haiku-20241022",
    displayName: "Claude 3.5 Haiku",
    contextWindow: 200000,
    maxOutputTokens: 8192,
    inputCostPerMtok: "0.8000",
    outputCostPerMtok: "4.0000",
    supportsCountTokens: true,
  },
];

async function main() {
  for (const model of DEFAULT_ANTHROPIC_MODELS) {
    const existing = await prisma.modelConfig.findFirst({
      where: { providerId: null, modelId: model.modelId },
    });

    if (existing) {
      await prisma.modelConfig.update({
        where: { id: existing.id },
        data: {
          displayName: model.displayName,
          contextWindow: model.contextWindow,
          maxOutputTokens: model.maxOutputTokens,
          inputCostPerMtok: model.inputCostPerMtok,
          outputCostPerMtok: model.outputCostPerMtok,
          supportsCountTokens: model.supportsCountTokens,
        },
      });
    } else {
      await prisma.modelConfig.create({
        data: {
          providerId: null,
          ...model,
        },
      });
    }
  }

  const existingCacheSettings = await prisma.cacheSettings.findFirst();
  if (!existingCacheSettings) {
    await prisma.cacheSettings.create({
      data: {
        cacheEnabled: true,
        defaultTtlSeconds: 3600,
        maxCacheTemperature: "0.30",
        bypassRealtimeKeywords: true,
        customBypassPatterns: [],
      },
    });
  }

  console.log("TokenWise seed completed.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
