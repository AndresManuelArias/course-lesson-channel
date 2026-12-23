import { app, BrowserWindow, dialog } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('node:child_process').ChildProcess | null} */
let serverProcess = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
let quitting = false;

function logLine(logFile, message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try {
    fs.appendFileSync(logFile, line);
  } catch {
    // ignore file logging errors
  }
  console.log(line.trim());
}

function getLogFile() {
  const dir = path.join(app.getPath("userData"), "logs");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "desktop-main.log");
}

function getServerEntry() {
  const fromEnv = process.env.DESKTOP_SERVER_ENTRY?.trim();
  if (fromEnv) return path.resolve(fromEnv);

  if (app.isPackaged) {
    return path.join(process.resourcesPath, "app-server", "server.js");
  }

  // Dev/default: use Next standalone output from this repo.
  const appRoot = path.resolve(__dirname, "..");
  return path.join(appRoot, ".next", "standalone", "server.js");
}

async function getFreePort(host) {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((err) => {
        if (err) reject(err);
        else if (!port) reject(new Error("No se pudo obtener puerto libre"));
        else resolve(port);
      });
    });
  });
}

async function waitForServer(url, timeoutMs, logFile) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status >= 200 && res.status < 500) return;
    } catch (error) {
      // server not ready yet
      if ((Date.now() - started) % 5000 < 250) {
        logLine(logFile, `Esperando servidor... (${error instanceof Error ? error.message : String(error)})`);
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timeout esperando servidor en ${url}`);
}

function stopServer(logFile) {
  if (!serverProcess || serverProcess.killed) return;
  const proc = serverProcess;
  logLine(logFile, `Deteniendo servidor Next (pid=${proc.pid ?? "?"})`);
  try {
    proc.kill("SIGTERM");
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill("SIGKILL");
    } catch {
      // ignore
    }
  }, 5000).unref?.();
  serverProcess = null;
}

async function runMigrationsIfPossible(env, logFile) {
  const appRoot = path.resolve(__dirname, "..");
  const candidates = [
    path.join(appRoot, "src", "db", "migrations"),
    path.join(process.resourcesPath || "", "db", "migrations"),
  ];
  const migrationsDir = candidates.find((p) => p && fs.existsSync(p));
  if (!migrationsDir) {
    logLine(logFile, "Migraciones omitidas: no se encontró carpeta de migraciones.");
    return;
  }

  const dbUrl = env.DATABASE_URL || `file:${path.join(env.APP_DATA_DIR, "database", "app.db")}`;
  logLine(logFile, `Ejecutando migraciones SQLite (${dbUrl})`);
  const { migrateSqliteDatabase } = await import("../scripts/sqlite-migrate.mjs");
  const result = migrateSqliteDatabase({ databaseUrl: dbUrl, migrationsDir });
  logLine(logFile, `[migrate] aplicadas=${result.applied.length} total=${result.total} db=${result.dbPath}`);
}

async function startNextServer(logFile) {
  const host = (process.env.HOST || "127.0.0.1").trim() || "127.0.0.1";
  const port = Number(process.env.PORT?.trim()) || await getFreePort(host);
  const serverEntry = getServerEntry();

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `No se encontró server.js de Next standalone en: ${serverEntry}\n` +
      "Ejecuta `npm run build` antes de `desktop:dev` o empaqueta con desktop:prepare.",
    );
  }

  const serverCwd = path.dirname(serverEntry);
  const dataDir = process.env.APP_DATA_DIR?.trim() || app.getPath("userData");
  fs.mkdirSync(dataDir, { recursive: true });

  const defaultDbUrl = `file:${path.join(dataDir, "database", "app.db")}`;
  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: host,
    HOST: host,
    PORT: String(port),
    APP_BASE_URL: process.env.APP_BASE_URL?.trim() || `http://${host}:${port}`,
    APP_DATA_DIR: dataDir,
    // Desktop defaults (web-safe: only applied when launching desktop shell).
    DATABASE_URL: process.env.DATABASE_URL?.trim() || defaultDbUrl,
    WHATSAPP_BAILEYS_AUTH_DIR:
      process.env.WHATSAPP_BAILEYS_AUTH_DIR?.trim() || path.join(dataDir, "whatsapp-auth"),
    UPLOADS_DIR: process.env.UPLOADS_DIR?.trim() || path.join(dataDir, "uploads"),
    LOGS_DIR: process.env.LOGS_DIR?.trim() || path.join(dataDir, "logs"),
    CRON_SECRET: process.env.CRON_SECRET?.trim() || "desktop-local-cron-secret",
    APP_DESKTOP_MODE: process.env.APP_DESKTOP_MODE?.trim() || "true",
    // Prisma/Next resolve relative paths from cwd; force standalone dir.
    ELECTRON_RUN_AS_NODE: "1",
  };

  logLine(logFile, `Iniciando Next standalone: ${serverEntry}`);
  logLine(logFile, `DATA_DIR=${dataDir} URL=${env.APP_BASE_URL}`);

  await runMigrationsIfPossible(env, logFile);

  const child = spawn(process.execPath, [serverEntry], {
    cwd: serverCwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  serverProcess = child;

  child.stdout?.on("data", (chunk) => {
    logLine(logFile, `[next] ${String(chunk).trimEnd()}`);
  });
  child.stderr?.on("data", (chunk) => {
    logLine(logFile, `[next:err] ${String(chunk).trimEnd()}`);
  });
  child.on("exit", (code, signal) => {
    logLine(logFile, `Servidor Next terminó (code=${code} signal=${signal})`);
    if (serverProcess === child) serverProcess = null;
    if (!quitting) {
      dialog.showErrorBox(
        "Servidor detenido",
        `El servidor local se detuvo inesperadamente (code=${code} signal=${signal}). Revisa logs en ${path.dirname(logFile)}`,
      );
      app.quit();
    }
  });

  await waitForServer(env.APP_BASE_URL, 60_000, logFile);
  return env.APP_BASE_URL;
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  mainWindow = win;
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

async function bootstrap() {
  const logFile = getLogFile();
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }

  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  const cleanup = () => {
    if (quitting) return;
    quitting = true;
    stopServer(logFile);
  };

  app.on("before-quit", cleanup);
  app.on("will-quit", cleanup);
  process.on("SIGINT", () => { cleanup(); app.quit(); });
  process.on("SIGTERM", () => { cleanup(); app.quit(); });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  await app.whenReady();
  const win = await createWindow();
  try {
    const url = await startNextServer(logFile);
    await win.loadURL(url);
  } catch (error) {
    const message = error instanceof Error ? error.stack || error.message : String(error);
    logLine(logFile, `Error de arranque: ${message}`);
    dialog.showErrorBox("No se pudo iniciar la app", message);
    stopServer(logFile);
    app.quit();
  }
}

bootstrap().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  try { dialog.showErrorBox("Error fatal", message); } catch {}
  app.quit();
});
