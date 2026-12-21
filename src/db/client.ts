/**
 * Prisma client singleton (infrastructure/DB wiring).
 *
 * Owns PrismaClient construction. Persistence adapters may import Prisma
 * types/error helpers, but this module is the single place that constructs
 * the client. Repositories receive the client via dependency injection.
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
