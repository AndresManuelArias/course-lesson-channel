import type {
  WhatsAppLessonMessage,
  WhatsAppPort,
  WhatsAppSendResult,
} from "@/application/ports/out";

export type MetaCloudAdapterConfig = {
  /** Graph API access token. */
  accessToken: string;
  /** WhatsApp Business phone number ID. */
  phoneNumberId: string;
  /** Graph API version, e.g. "v20.0". */
  apiVersion: string;
  /** Request timeout in milliseconds (default: 15000). */
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 15_000;

type MetaMessagesResponse = {
  messages?: Array<{ id?: string }>;
};

type MetaErrorResponse = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
};

/**
 * WhatsApp Cloud API adapter (Meta) (HU-09).
 *
 * Transport-only: maps a lesson message to a Graph API payload and returns the
 * provider message id. Business rules (read-gate, idempotency, completion)
 * live in application/domain layers.
 */
export class MetaCloudAdapter implements WhatsAppPort {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly apiVersion: string;
  private readonly timeoutMs: number;

  constructor(config: MetaCloudAdapterConfig) {
    this.accessToken = config.accessToken;
    this.phoneNumberId = config.phoneNumberId;
    this.apiVersion = config.apiVersion;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async sendLessonMessage(
    message: WhatsAppLessonMessage,
  ): Promise<WhatsAppSendResult> {
    const url = this.buildMessagesUrl();

    // WhatsApp audio messages do not support captions. Send lesson text as a
    // separate text message first so the student receives the text.
    const bodyText = buildLessonText(message);
    if (message.contentType === "audio" && message.mediaUrl && bodyText) {
      const textPayload = {
        messaging_product: "whatsapp" as const,
        to: normalizeWhatsAppRecipient(message.toPhone),
        type: "text" as const,
        text: { body: truncate(bodyText, 4096), preview_url: false },
      };
      await this.postJson(url, textPayload);
    }

    const payload = buildMetaMessagePayload(message);
    const parsed = await this.postJson(url, payload);

    const providerMessageId = extractMessageId(parsed);
    if (!providerMessageId) {
      throw new Error(
        `Meta WhatsApp API response missing messages[0].id: ${truncate(JSON.stringify(parsed), 500)}`,
      );
    }

    return { providerMessageId, providerStatus: "sent" };
  }

  private async postJson(url: string, payload: Record<string, unknown>): Promise<unknown> {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const rawBody = await response.text();
    const parsed = safeJsonParse(rawBody);

    if (!response.ok) {
      const detail = formatMetaError(parsed, rawBody);
      throw new Error(
        `Meta WhatsApp API error (${response.status} ${response.statusText}): ${detail}`,
      );
    }

    return parsed;
  }

  private buildMessagesUrl(): string {
    const version = this.apiVersion.replace(/^\/+|\/+$/g, "");
    const phoneNumberId = encodeURIComponent(this.phoneNumberId);
    return `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;
  }
}

/**
 * Maps a lesson to a WhatsApp Cloud API message payload.
 *
 * Exported for unit tests (pure mapping, no I/O).
 */
export function buildMetaMessagePayload(
  message: WhatsAppLessonMessage,
): Record<string, unknown> {
  const to = normalizeWhatsAppRecipient(message.toPhone);
  const base = {
    messaging_product: "whatsapp" as const,
    to,
  };

  const bodyText = buildLessonText(message);

  if (message.contentType === "audio" && message.mediaUrl) {
    return {
      ...base,
      type: "audio",
      audio: { link: message.mediaUrl },
    };
  }

  if (message.contentType === "video" && message.mediaUrl) {
    return {
      ...base,
      type: "video",
      video: {
        link: message.mediaUrl,
        ...(bodyText ? { caption: truncate(bodyText, 1024) } : {}),
      },
    };
  }

  if (message.contentType === "image" && message.mediaUrl) {
    return {
      ...base,
      type: "image",
      image: {
        link: message.mediaUrl,
        ...(bodyText ? { caption: truncate(bodyText, 1024) } : {}),
      },
    };
  }

  if (message.contentType === "document" && message.mediaUrl) {
    return {
      ...base,
      type: "document",
      document: {
        link: message.mediaUrl,
        ...(bodyText ? { caption: truncate(bodyText, 1024) } : {}),
      },
    };
  }

  // Link lessons (or any lesson missing a media URL) fall back to a text message.
  // preview_url enables WhatsApp's link preview when a URL is present.
  return {
    ...base,
    type: "text",
    text: {
      body: truncate(bodyText, 4096),
      preview_url: hasAnyUrl(message),
    },
  };
}

/** Builds the human-readable message body for a lesson. */
export function buildLessonText(message: WhatsAppLessonMessage): string {
  const lines: string[] = [];
  const title = message.lessonTitle?.trim();
  const caption = message.caption?.trim();
  // Only include URLs for link lessons. File/media lessons must not expose file paths/URLs in message text.
  const url =
    message.contentType === "link"
      ? (message.externalUrl ?? message.mediaUrl ?? "").trim()
      : "";

  if (title) lines.push(title);
  if (caption && caption !== title) lines.push(caption);
  if (url) lines.push(url);

  return lines.join("\n\n");
}

function hasAnyUrl(message: WhatsAppLessonMessage): boolean {
  return Boolean((message.externalUrl ?? message.mediaUrl ?? "").trim());
}

/**
 * Normalizes a recipient phone for Meta's API (digits, no leading '+').
 * Keeps other characters out; does not guess country codes.
 */
export function normalizeWhatsAppRecipient(phone: string): string {
  const trimmed = phone.trim();
  const withoutPlus = trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
  // Remove common formatting chars (spaces, dashes, parens). Leave digits and any
  // other chars intact so we don't silently corrupt unexpected formats.
  return withoutPlus.replace(/[\s\-()]/g, "");
}

function extractMessageId(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== "object") return null;
  const messages = (parsed as MetaMessagesResponse).messages;
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const id = messages[0]?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function formatMetaError(parsed: unknown, rawBody: string): string {
  if (parsed && typeof parsed === "object") {
    const err = (parsed as MetaErrorResponse).error;
    if (err && typeof err === "object") {
      const parts = [
        err.message ? String(err.message) : null,
        err.type ? `type=${err.type}` : null,
        typeof err.code === "number" ? `code=${err.code}` : null,
        typeof err.error_subcode === "number"
          ? `subcode=${err.error_subcode}`
          : null,
        err.fbtrace_id ? `fbtrace_id=${err.fbtrace_id}` : null,
      ].filter(Boolean);
      if (parts.length > 0) return parts.join(" | ");
    }
  }
  return truncate(rawBody, 500) || "(empty response body)";
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}...`;
}
