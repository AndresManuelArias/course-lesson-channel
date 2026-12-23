import path from "node:path";

export function getDesktopConfig(env = process.env) {
  const host = (env.HOST || "127.0.0.1").trim() || "127.0.0.1";
  const port = env.PORT?.trim() || "";
  return {
    host,
    port,
    appDataDir: env.APP_DATA_DIR?.trim() || "",
    disableInternalCron: env.DISABLE_INTERNAL_CRON?.trim() === "true",
  };
}

export function resolveStandaloneServerPath(appPath) {
  return path.join(appPath, ".next", "standalone", "server.js");
}
