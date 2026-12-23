import path from "node:path";

import { describe, expect, it } from "vitest";

import { EnvValidationError, readEnv } from "./env";

const BASE_ENV = {
  DATABASE_URL: "file:./test.db",
  CRON_SECRET: "test-secret",
} as const;

describe("readEnv (WhatsApp provider config swap)", () => {
  it("defaults to local simulator provider when WHATSAPP_PROVIDER is omitted", () => {
    const config = readEnv({ ...BASE_ENV });

    expect(config.whatsapp.provider).toBe("local");
  });

  it("selects local (simulator) provider by config", () => {
    const config = readEnv({ ...BASE_ENV, WHATSAPP_PROVIDER: "local" });

    expect(config.whatsapp.provider).toBe("local");
  });

  it("selects meta provider by config when required Meta env vars are present", () => {
    const config = readEnv({
      ...BASE_ENV,
      WHATSAPP_PROVIDER: "meta",
      WHATSAPP_META_ACCESS_TOKEN: "token",
      WHATSAPP_META_PHONE_NUMBER_ID: "123456789",
      WHATSAPP_META_VERIFY_TOKEN: "verify-token",
      WHATSAPP_META_API_VERSION: "v20.0",
    });

    expect(config.whatsapp.provider).toBe("meta");
    expect(config.whatsapp.meta).toMatchObject({
      accessToken: "token",
      phoneNumberId: "123456789",
      verifyToken: "verify-token",
      apiVersion: "v20.0",
    });
  });

  it("selects baileys provider by config and uses configured auth dir", () => {
    const config = readEnv({
      ...BASE_ENV,
      WHATSAPP_PROVIDER: "baileys",
      WHATSAPP_BAILEYS_AUTH_DIR: ".data/wa-auth-test",
    });

    expect(config.whatsapp.provider).toBe("baileys");
    expect(config.whatsapp.baileys.authDir).toBe(path.resolve(process.cwd(), ".data/wa-auth-test"));
  });

  it("uses default Baileys auth dir when WHATSAPP_PROVIDER=baileys and no dir is set", () => {
    const config = readEnv({ ...BASE_ENV, WHATSAPP_PROVIDER: "baileys" });

    expect(config.whatsapp.provider).toBe("baileys");
    expect(config.whatsapp.baileys.authDir).toBe(path.resolve(process.cwd(), ".data/whatsapp-baileys-auth"));
  });

  it("fails clearly for an unsupported WHATSAPP_PROVIDER value", () => {
    expect(() => readEnv({ ...BASE_ENV, WHATSAPP_PROVIDER: "twilio" })).toThrow(
      EnvValidationError,
    );
    expect(() => readEnv({ ...BASE_ENV, WHATSAPP_PROVIDER: "twilio" })).toThrow(
      /Invalid WHATSAPP_PROVIDER "twilio".*local, meta, baileys/,
    );
  });

  it("fails clearly when WHATSAPP_PROVIDER=meta is missing required Meta env vars", () => {
    expect(() =>
      readEnv({
        ...BASE_ENV,
        WHATSAPP_PROVIDER: "meta",
        WHATSAPP_META_ACCESS_TOKEN: "",
        WHATSAPP_META_PHONE_NUMBER_ID: "",
        WHATSAPP_META_VERIFY_TOKEN: "",
      }),
    ).toThrow(/WHATSAPP_PROVIDER=meta requires environment variables/);
  });

  it("requires DATABASE_URL and CRON_SECRET (config contract)", () => {
    expect(() => readEnv({ CRON_SECRET: "x" })).toThrow(/DATABASE_URL/);
    expect(() => readEnv({ DATABASE_URL: "file:./test.db" })).toThrow(
      /CRON_SECRET/,
    );
  });

  it("defaults DATABASE_URL to desktop data dir when APP_DATA_DIR is set", () => {
    const config = readEnv({
      CRON_SECRET: "test-secret",
      APP_DATA_DIR: "/tmp/course-data",
    });

    expect(config.db.url).toBe(
      `file:${path.join(path.resolve("/tmp/course-data"), "database", "app.db")}`,
    );
  });

  it("defaults DATABASE_URL to desktop data dir when DATA_DIR is set", () => {
    const config = readEnv({
      CRON_SECRET: "test-secret",
      DATA_DIR: "/tmp/course-data-legacy",
    });

    expect(config.db.url).toBe(
      `file:${path.join(path.resolve("/tmp/course-data-legacy"), "database", "app.db")}`,
    );
  });

  it("keeps explicit DATABASE_URL over desktop data-dir default (web/dev unchanged)", () => {
    const config = readEnv({
      ...BASE_ENV,
      DATABASE_URL: "file:./dev.db",
      APP_DATA_DIR: "/tmp/course-data",
    });

    expect(config.db.url).toBe("file:./dev.db");
  });

  it("exposes web-safe runtime defaults when optional desktop vars are unset", () => {
    const config = readEnv({ ...BASE_ENV });

    expect(config.runtime).toEqual({
      host: "127.0.0.1",
      port: null,
      appBaseUrl: null,
      disableInternalCron: false,
      desktopMode: false,
    });
  });

  it("parses optional desktop/runtime vars", () => {
    const config = readEnv({
      ...BASE_ENV,
      HOST: "0.0.0.0",
      PORT: "4010",
      APP_BASE_URL: "http://localhost:4010/",
      DISABLE_INTERNAL_CRON: "true",
      APP_DESKTOP_MODE: "true",
    });

    expect(config.runtime).toEqual({
      host: "0.0.0.0",
      port: 4010,
      appBaseUrl: "http://localhost:4010",
      disableInternalCron: true,
      desktopMode: true,
    });
  });

  it("accepts falsey DISABLE_INTERNAL_CRON values and empty optional runtime vars", () => {
    const config = readEnv({
      ...BASE_ENV,
      HOST: "",
      PORT: "",
      APP_BASE_URL: "",
      DISABLE_INTERNAL_CRON: "0",
      APP_DESKTOP_MODE: "",
    });

    expect(config.runtime).toEqual({
      host: "127.0.0.1",
      port: null,
      appBaseUrl: null,
      disableInternalCron: false,
      desktopMode: false,
    });
  });

  it("fails clearly for invalid PORT", () => {
    expect(() => readEnv({ ...BASE_ENV, PORT: "abc" })).toThrow(EnvValidationError);
    expect(() => readEnv({ ...BASE_ENV, PORT: "abc" })).toThrow(/Invalid PORT/);
  });

  it("fails clearly for invalid DISABLE_INTERNAL_CRON", () => {
    expect(() => readEnv({ ...BASE_ENV, DISABLE_INTERNAL_CRON: "maybe" })).toThrow(
      /Invalid DISABLE_INTERNAL_CRON/,
    );
  });

  it("fails clearly for invalid APP_BASE_URL", () => {
    expect(() => readEnv({ ...BASE_ENV, APP_BASE_URL: "not-a-url" })).toThrow(
      /Invalid APP_BASE_URL/,
    );
  });
});
