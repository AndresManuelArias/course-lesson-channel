/**
 * Prisma client singleton (infrastructure/DB wiring).
 *
 * This is the only place that should import @prisma/client directly.
 * Repositories (F2.11) will receive this client via dependency injection.
 *
 * Keep this module free of domain/business logic.
 */
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export type { PrismaClient };
