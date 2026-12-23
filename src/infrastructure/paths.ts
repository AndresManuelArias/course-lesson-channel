import path from "node:path";

/**
 * Centralized runtime paths for web/desktop.
 *
 * Web-safe defaults preserve current behavior (cwd-based).
 * Desktop can override by setting APP_DATA_DIR (or DATA_DIR) to Electron userData.
 */
export type AppPaths = {
  dataDir: string;
  uploadsDir: string;
  lessonsUploadsDir: string;
  baileysAuthDir: string;
  logsDir: string;
  databaseUrl: string;
};

function trim(value: string | undefined): string {
  return value?.trim() ?? "";
}

function resolveFromBase(baseDir: string, value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(baseDir, value);
}

export function getDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = trim(env.APP_DATA_DIR) || trim(env.DATA_DIR);
  return configured ? path.resolve(configured) : process.cwd();
}

export function getUploadsDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = trim(env.UPLOADS_DIR);
  if (configured) return resolveFromBase(getDataDir(env), configured);
  return path.join(getDataDir(env), "public", "uploads");
}

export function getLessonsUploadsDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(getUploadsDir(env), "lessons");
}

export function getBaileysAuthDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = trim(env.WHATSAPP_BAILEYS_AUTH_DIR);
  if (configured) return resolveFromBase(getDataDir(env), configured);
  return path.resolve(getDataDir(env), ".data", "whatsapp-baileys-auth");
}

export function getLogsDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = trim(env.LOGS_DIR);
  if (configured) return resolveFromBase(getDataDir(env), configured);
  return path.join(getDataDir(env), "logs");
}

/**
 * Returns DATABASE_URL as-is when provided. This keeps web behavior unchanged.
 * Desktop bootstrap can set DATABASE_URL to an absolute file: URL under userData.
 */
export function getDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return trim(env.DATABASE_URL);
}

export function getAppPaths(env: NodeJS.ProcessEnv = process.env): AppPaths {
  return {
    dataDir: getDataDir(env),
    uploadsDir: getUploadsDir(env),
    lessonsUploadsDir: getLessonsUploadsDir(env),
    baileysAuthDir: getBaileysAuthDir(env),
    logsDir: getLogsDir(env),
    databaseUrl: getDatabaseUrl(env),
  };
}
