/**
 * Server-side environment contract.
 *
 * This module is the single source of truth for reading environment variables.
 * It validates configuration at runtime and exposes a typed, frozen config object.
 *
 * IMPORTANT: server-only. Never import from Client Components or expose secrets
 * via NEXT_PUBLIC_* variables.
 */

import path from "node:path";

import { getDataDir } from "@/infrastructure/paths";

if (typeof window !== "undefined") {
  throw new Error(
    "@/infrastructure/config/env is server-only and must not be imported in the browser.",
  );
}

export const WHATSAPP_PROVIDERS = ["local", "meta", "baileys"] as const;
export type WhatsAppProvider = (typeof WHATSAPP_PROVIDERS)[number];

export type MetaWhatsAppConfig = {
  /** Graph API access token (required when provider=meta). */
  accessToken: string;
  /** WhatsApp Business phone number ID (required when provider=meta). */
  phoneNumberId: string;
  /** Graph API version, e.g. "v20.0". */
  apiVersion: string;
  /** Webhook verification token for the Meta challenge (required when provider=meta). */
  verifyToken: string;
  /** App secret used to validate X-Hub-Signature-256 (optional but recommended). */
  appSecret: string;
};

export type BaileysWhatsAppConfig = {
  /** Directory for the linked-device authentication state. */
  authDir: string;
};

export type RuntimeConfig = {
  /** Bind host for desktop/local runtime surfaces (informational; default 127.0.0.1). */
  host: string;
  /** Optional preferred port for local runtime. */
  port: number | null;
  /** Optional explicit base URL used by internal schedulers/callers. */
  appBaseUrl: string | null;
  /** When true, the in-process daily-lessons scheduler must not start. */
  disableInternalCron: boolean;
  /** Desktop runtime mode (Electron shell). Enables local-only desktop behaviors. */
  desktopMode: boolean;
};

export type AppConfig = {
  /** Current runtime mode. */
  nodeEnv: "development" | "test" | "production";
  db: {
    /**
     * ORM connection string.
     * - SQLite dev:  file:./dev.db
     * - PostgreSQL:  postgresql://user:pass@host:5432/db?schema=public
     */
    url: string;
  };
  whatsapp: {
    /** Selected WhatsAppPort adapter (HU-09). */
    provider: WhatsAppProvider;
    /** Meta Cloud API config (used only when provider=meta). */
    meta: MetaWhatsAppConfig;
    /** Baileys linked-device config (used only when provider=baileys). */
    baileys: BaileysWhatsAppConfig;
  };
  cron: {
    /** Shared secret protecting the daily-lessons cron endpoint. */
    secret: string;
  };
  /** Optional desktop/runtime settings (web-safe defaults). */
  runtime: RuntimeConfig;
};

type EnvSource = Record<string, string | undefined>;

function readString(
  source: EnvSource,
  name: string,
  options?: { defaultValue?: string; trim?: boolean },
): string {
  const raw = source[name];
  const value = (options?.trim === false ? raw : raw?.trim()) ?? "";
  if (value !== "") return value;
  if (options?.defaultValue !== undefined) return options.defaultValue;
  return "";
}

function requireString(source: EnvSource, name: string): string {
  const value = readString(source, name);
  if (value === "") {
    throw new EnvValidationError(
      `Missing required environment variable: ${name}`,
    );
  }
  return value;
}

function parseWhatsAppProvider(value: string): WhatsAppProvider {
  if ((WHATSAPP_PROVIDERS as readonly string[]).includes(value)) {
    return value as WhatsAppProvider;
  }
  throw new EnvValidationError(
    `Invalid WHATSAPP_PROVIDER "${value}". Expected one of: ${WHATSAPP_PROVIDERS.join(", ")}`,
  );
}

function parseNodeEnv(
  value: string | undefined,
): AppConfig["nodeEnv"] {
  if (value === "production" || value === "test" || value === "development") {
    return value;
  }
  return "development";
}

function parseBoolean(value: string, name: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized === "") return false;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new EnvValidationError(
    `Invalid ${name} "${value}". Expected a boolean (true/false/1/0/yes/no/on/off).`,
  );
}

function parseOptionalPort(value: string): number | null {
  const normalized = value.trim();
  if (normalized === "") return null;
  if (!/^[0-9]+$/.test(normalized)) {
    throw new EnvValidationError(
      `Invalid PORT "${value}". Expected an integer between 1 and 65535.`,
    );
  }
  const port = Number(normalized);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new EnvValidationError(
      `Invalid PORT "${value}". Expected an integer between 1 and 65535.`,
    );
  }
  return port;
}

function parseOptionalUrl(value: string, name: string): string | null {
  const normalized = value.trim();
  if (normalized === "") return null;
  try {
    // Validate as URL; normalize by removing a single trailing slash for stable base URL joins.
    const parsed = new URL(normalized);
    void parsed;
    return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
  } catch {
    throw new EnvValidationError(`Invalid ${name} "${value}". Expected a valid URL.`);
  }
}

export class EnvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvValidationError";
  }
}

function readDatabaseUrl(source: EnvSource): string {
  const configured = readString(source, "DATABASE_URL");
  if (configured !== "") return configured;

  // Desktop mode: APP_DATA_DIR/DATA_DIR indicates a managed user-data directory.
  // Default to a local SQLite DB under that directory so Electron can boot
  // without requiring a preconfigured DATABASE_URL. Web/dev still requires
  // DATABASE_URL when no data dir override is set.
  const hasDataDirOverride =
    readString(source, "APP_DATA_DIR") !== "" || readString(source, "DATA_DIR") !== "";
  if (hasDataDirOverride) {
    const dataDir = getDataDir(source as NodeJS.ProcessEnv);
    return `file:${path.join(dataDir, "database", "app.db")}`;
  }

  throw new EnvValidationError("Missing required environment variable: DATABASE_URL");
}

/**
 * Reads and validates environment variables into a typed config object.
 * Pure function: does not mutate process.env and is safe to call in tests.
 */
export function readEnv(source: EnvSource = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(source.NODE_ENV);
  const provider = parseWhatsAppProvider(
    readString(source, "WHATSAPP_PROVIDER", { defaultValue: "local" }),
  );

  const databaseUrl = readDatabaseUrl(source);
  const cronSecret = requireString(source, "CRON_SECRET");

  const meta: MetaWhatsAppConfig = {
    accessToken: readString(source, "WHATSAPP_META_ACCESS_TOKEN"),
    phoneNumberId: readString(source, "WHATSAPP_META_PHONE_NUMBER_ID"),
    apiVersion: readString(source, "WHATSAPP_META_API_VERSION", {
      defaultValue: "v20.0",
    }),
    verifyToken: readString(source, "WHATSAPP_META_VERIFY_TOKEN"),
    appSecret: readString(source, "WHATSAPP_META_APP_SECRET"),
  };

  const baileys: BaileysWhatsAppConfig = {
    authDir: readString(source, "WHATSAPP_BAILEYS_AUTH_DIR", {
      defaultValue: ".data/whatsapp-baileys-auth",
    }),
  };

  if (provider === "meta") {
    const requiredMeta: Array<[keyof MetaWhatsAppConfig, string]> = [
      ["accessToken", "WHATSAPP_META_ACCESS_TOKEN"],
      ["phoneNumberId", "WHATSAPP_META_PHONE_NUMBER_ID"],
      ["verifyToken", "WHATSAPP_META_VERIFY_TOKEN"],
    ];
    const missing = requiredMeta
      .filter(([key]) => meta[key] === "")
      .map(([, envName]) => envName);
    if (missing.length > 0) {
      throw new EnvValidationError(
        `WHATSAPP_PROVIDER=meta requires environment variables: ${missing.join(", ")}`,
      );
    }
  }

  const runtime: RuntimeConfig = {
    host: readString(source, "HOST", { defaultValue: "127.0.0.1" }),
    port: parseOptionalPort(readString(source, "PORT")),
    appBaseUrl: parseOptionalUrl(readString(source, "APP_BASE_URL"), "APP_BASE_URL"),
    disableInternalCron: parseBoolean(readString(source, "DISABLE_INTERNAL_CRON"), "DISABLE_INTERNAL_CRON"),
    desktopMode: parseBoolean(readString(source, "APP_DESKTOP_MODE"), "APP_DESKTOP_MODE"),
  };

  const config: AppConfig = {
    nodeEnv,
    db: { url: databaseUrl },
    whatsapp: { provider, meta, baileys },
    cron: { secret: cronSecret },
    runtime,
  };

  return deepFreeze(config);
}

function deepFreeze<T extends object>(obj: T): T {
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return Object.freeze(obj);
}

let cachedEnv: AppConfig | undefined;

/**
 * Returns the validated server config (cached after first successful read).
 * Throws EnvValidationError when the environment contract is not satisfied.
 */
export function getServerEnv(): AppConfig {
  if (!cachedEnv) {
    cachedEnv = readEnv(process.env);
  }
  return cachedEnv;
}

/**
 * Resets the cached config. Intended for tests only.
 */
export function resetServerEnvCache(): void {
  cachedEnv = undefined;
}

/**
 * Lazy typed config object. Properties are resolved from validated process.env
 * on first access, so importing this module does not fail at build/import time.
 * Prefer `getServerEnv()` when you need explicit control or better error locality.
 */
export const env: AppConfig = new Proxy({} as AppConfig, {
  get(_target, prop: string | symbol) {
    const config = getServerEnv();
    return Reflect.get(config as object, prop);
  },
  ownKeys() {
    return Reflect.ownKeys(getServerEnv() as object);
  },
  getOwnPropertyDescriptor(_target, prop) {
    const config = getServerEnv();
    const descriptor = Reflect.getOwnPropertyDescriptor(config as object, prop);
    if (descriptor) {
      return { ...descriptor, configurable: true };
    }
    return undefined;
  },
});
