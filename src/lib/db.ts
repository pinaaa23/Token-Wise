import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __tokenwisePrisma?: PrismaClient;
};

/** Shared PrismaClient singleton to prevent exhausting connections during dev HMR. */
export const prisma =
  globalForPrisma.__tokenwisePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__tokenwisePrisma = prisma;
}
