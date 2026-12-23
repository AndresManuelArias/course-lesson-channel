import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getAppPaths,
  getBaileysAuthDir,
  getDataDir,
  getLessonsUploadsDir,
  getLogsDir,
} from "./paths";

describe("infrastructure/paths", () => {
  it("defaults to cwd for web-safe behavior", () => {
    const env = {} as unknown as NodeJS.ProcessEnv;
    expect(getDataDir(env)).toBe(process.cwd());
    expect(getLessonsUploadsDir(env)).toBe(
      path.join(process.cwd(), "public", "uploads", "lessons"),
    );
    expect(getBaileysAuthDir(env)).toBe(
      path.resolve(process.cwd(), ".data", "whatsapp-baileys-auth"),
    );
    expect(getLogsDir(env)).toBe(path.join(process.cwd(), "logs"));
  });

  it("uses APP_DATA_DIR as base when provided (desktop)", () => {
    const env = { APP_DATA_DIR: "/tmp/course-data" } as unknown as NodeJS.ProcessEnv;
    expect(getDataDir(env)).toBe(path.resolve("/tmp/course-data"));
    expect(getLessonsUploadsDir(env)).toBe(
      path.join(path.resolve("/tmp/course-data"), "public", "uploads", "lessons"),
    );
    expect(getBaileysAuthDir(env)).toBe(
      path.resolve("/tmp/course-data", ".data", "whatsapp-baileys-auth"),
    );
  });

  it("respects explicit override dirs", () => {
    const env = {
      APP_DATA_DIR: "/tmp/course-data",
      UPLOADS_DIR: "custom-uploads",
      WHATSAPP_BAILEYS_AUTH_DIR: "/var/lib/baileys-auth",
      LOGS_DIR: "custom-logs",
      DATABASE_URL: "file:/tmp/course-data/app.db",
    } as unknown as NodeJS.ProcessEnv;

    const p = getAppPaths(env);
    expect(p.uploadsDir).toBe(path.resolve("/tmp/course-data", "custom-uploads"));
    expect(p.lessonsUploadsDir).toBe(
      path.join(path.resolve("/tmp/course-data", "custom-uploads"), "lessons"),
    );
    expect(p.baileysAuthDir).toBe(path.resolve("/var/lib/baileys-auth"));
    expect(p.logsDir).toBe(path.resolve("/tmp/course-data", "custom-logs"));
    expect(p.databaseUrl).toBe("file:/tmp/course-data/app.db");
  });
});
