import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function dbPathFromUrl(databaseUrl) {
  if (!databaseUrl?.startsWith("file:")) {
    throw new Error(`DATABASE_URL no soportada para migración SQLite: ${databaseUrl}`);
  }
  let p = databaseUrl.slice("file:".length);
  // Handle file:///abs/path and file://localhost/abs/path
  if (p.startsWith("///")) p = p.slice(2);
  else if (p.startsWith("//localhost/")) p = p.slice("//localhost".length);
  if (!p) throw new Error("DATABASE_URL SQLite inválida");
  return decodeURIComponent(p);
}

function listMigrationDirs(migrationsDir) {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function readMigrationSql(migrationsDir, name) {
  const file = path.join(migrationsDir, name, "migration.sql");
  return fs.readFileSync(file, "utf8");
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function ensureMigrationsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "checksum" TEXT NOT NULL,
      "finished_at" DATETIME,
      "migration_name" TEXT NOT NULL,
      "logs" TEXT,
      "rolled_back_at" DATETIME,
      "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    );
  `);
}

function hasAppliedMigration(db, name) {
  const row = db
    .prepare(
      `SELECT id FROM "_prisma_migrations" WHERE migration_name = ? AND finished_at IS NOT NULL AND rolled_back_at IS NULL LIMIT 1`,
    )
    .get(name);
  return !!row;
}

function recordAppliedMigration(db, name, checksum) {
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
     VALUES (?, ?, CURRENT_TIMESTAMP, ?, NULL, NULL, CURRENT_TIMESTAMP, 1)`,
  ).run(id, checksum, name);
}

function backupDatabaseIfExists(dbPath) {
  if (!fs.existsSync(dbPath)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = `${dbPath}.bak-${stamp}`;
  fs.copyFileSync(dbPath, backupPath);
  // also keep/overwrite a stable latest backup for easy recovery
  fs.copyFileSync(dbPath, `${dbPath}.bak`);
  return backupPath;
}

function isSqliteLockedError(error) {
  const msg = String(error?.message ?? error ?? "");
  return msg.includes("SQLITE_BUSY") || msg.toLowerCase().includes("database is locked");
}

function isSqliteCorruptError(error) {
  const msg = String(error?.message ?? error ?? "");
  return msg.includes("SQLITE_CORRUPT") || msg.toLowerCase().includes("database disk image is malformed");
}

export function migrateSqliteDatabase({ databaseUrl, migrationsDir }) {
  const dbPath = dbPathFromUrl(databaseUrl);
  ensureDir(dbPath);

  const existedBefore = fs.existsSync(dbPath);
  const migrations = listMigrationDirs(migrationsDir);
  let db;
  try {
    db = new DatabaseSync(dbPath);
  } catch (error) {
    if (isSqliteCorruptError(error)) {
      throw new Error(`DB SQLite corrupta: ${dbPath}. Restaura desde backup (.bak) o elimina el archivo dañado. Detalle: ${String(error?.message ?? error)}`);
    }
    throw error;
  }

  try {
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    ensureMigrationsTable(db);
  } catch (error) {
    try { db.close(); } catch {}
    throw error;
  }

  // Determine pending migrations (clean)
  const pendingNames = [];
  for (const name of migrations) {
    const sql = readMigrationSql(migrationsDir, name);
    if (!hasAppliedMigration(db, name)) pendingNames.push({ name, sql, checksum: sha256(sql) });
  }

  let backupPath = null;
  if (pendingNames.length > 0 && existedBefore) {
    backupPath = backupDatabaseIfExists(dbPath);
  }

  const applied = [];
  try {
    for (const m of pendingNames) {
      db.exec("BEGIN IMMEDIATE;");
      try {
        db.exec(m.sql);
        recordAppliedMigration(db, m.name, m.checksum);
        db.exec("COMMIT;");
        applied.push(m.name);
      } catch (error) {
        try { db.exec("ROLLBACK;"); } catch {}
        throw error;
      }
    }
  } catch (error) {
    if (isSqliteLockedError(error)) {
      throw new Error(`DB SQLite bloqueada: ${dbPath}. Cierra otra instancia de la app y reintenta. Detalle: ${String(error?.message ?? error)}`);
    }
    if (isSqliteCorruptError(error)) {
      throw new Error(`DB SQLite corrupta durante migración: ${dbPath}. Backup: ${backupPath ?? `${dbPath}.bak`}. Detalle: ${String(error?.message ?? error)}`);
    }
    throw error;
  } finally {
    try { db.close(); } catch {}
  }

  return { dbPath, applied, total: migrations.length, backupPath };
}

function argValue(name) {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const databaseUrl = argValue("--database-url") || process.env.DATABASE_URL;
  const migrationsDir = argValue("--migrations-dir") || path.resolve("src/db/migrations");
  const result = migrateSqliteDatabase({ databaseUrl, migrationsDir });
  console.log(JSON.stringify(result));
}
