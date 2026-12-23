/**
 * Prisma client singleton (ORM adapter support).
 *
 * This lives in the infrastructure/db area (not domain/application). Repositories
 * in src/adapters/persistence will use this client to implement outbound ports.
 *
 * Keep this module server-only. Never import from Client Components.
 */

import fs from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";
import { getDataDir } from "@/infrastructure/paths";

function ensureDatabaseUrlForDesktop(): void {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return;

  const hasDataDirOverride =
    (process.env.APP_DATA_DIR?.trim() ?? "") !== "" ||
    (process.env.DATA_DIR?.trim() ?? "") !== "";
  if (!hasDataDirOverride) return;

  // Desktop mode: default to a SQLite DB under the managed data directory so
  // Prisma can boot without a pre-set DATABASE_URL. Web/dev keep env-required.
  const dataDir = getDataDir(process.env);
  const dbDir = path.join(dataDir, "database");
  fs.mkdirSync(dbDir, { recursive: true });
  process.env.DATABASE_URL = `file:${path.join(dbDir, "app.db")}`;
}

ensureDatabaseUrlForDesktop();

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
