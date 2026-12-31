import { createHmac, timingSafeEqual } from "node:crypto";

import { getContainer } from "@/infrastructure/container";

export type NormalizedReadEvent =
  | { kind: "deliveryId"; deliveryId: string }
  | { kind: "providerMessageId"; providerMessageId: string }
  | { kind: "inboundUserMessage"; phone: string; messageId?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function getArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function safeEqualSecret(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

function extractProvidedSecret(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (token) return token;
  }

  const simulatorSecret = request.headers.get("x-simulator-secret")?.trim();
  if (simulatorSecret) return simulatorSecret;

  const cronSecret = request.headers.get("x-cron-secret")?.trim();
  if (cronSecret) return cronSecret;

  return null;
}

/**
 * Normalizes supported webhook payloads into read events.
 * Supported shapes:
 * - Local/simulator: { deliveryId } or { type:"read", deliveryId }
 * - Local/simulator by provider id: { providerMessageId } / { messageId } / { wamid }
 * - Meta WhatsApp Cloud status webhook: entry[].changes[].value.statuses[] with status="read"
 *
 * Non-read Meta statuses are ignored. Unknown shapes return an empty list (safe no-op).
 */
export function normalizeReadEvents(payload: unknown): NormalizedReadEvent[] {
  if (!isRecord(payload)) return [];

  const events: NormalizedReadEvent[] = [];
  const topType = asNonEmptyString(payload.type)?.toLowerCase() ?? null;
  const topEvent = asNonEmptyString(payload.event)?.toLowerCase() ?? null;
  const explicitType = topType ?? topEvent;
  const explicitNonRead = explicitType !== null && explicitType !== "read";

  // Local/simulator direct delivery id.
  const deliveryId = asNonEmptyString(payload.deliveryId);
  if (deliveryId && !explicitNonRead) {
    events.push({ kind: "deliveryId", deliveryId });
  }

  // Local/simulator explicit provider message id (only when explicitly named).
  const providerMessageId =
    asNonEmptyString(payload.providerMessageId) ??
    asNonEmptyString(payload.messageId) ??
    asNonEmptyString(payload.wamid);
  if (providerMessageId && !explicitNonRead) {
    events.push({ kind: "providerMessageId", providerMessageId });
  }

  // Meta WhatsApp Cloud webhook statuses.
  for (const entry of getArray(payload.entry)) {
    if (!isRecord(entry)) continue;
    for (const change of getArray(entry.changes)) {
      if (!isRecord(change)) continue;
      const value = change.value;
      if (!isRecord(value)) continue;
      for (const status of getArray(value.statuses)) {
        if (!isRecord(status)) continue;
        const statusName = asNonEmptyString(status.status)?.toLowerCase();
        if (statusName !== "read") continue;
        const id = asNonEmptyString(status.id);
        if (!id) continue;
        events.push({ kind: "providerMessageId", providerMessageId: id });
      }

      // Meta inbound messages (user replies). Treat as read signal when a pending delivery exists.
      for (const msg of getArray(value.messages)) {
        if (!isRecord(msg)) continue;
        const from = asNonEmptyString(msg.from);
        if (!from) continue;
        const msgType = asNonEmptyString(msg.type)?.toLowerCase() ?? null;
        // Ignore non-user/system message types we don't expect.
        if (msgType === "system" || msgType === "reaction") continue;
        const messageId = asNonEmptyString(msg.id) ?? undefined;
        events.push({ kind: "inboundUserMessage", phone: from, messageId });
      }
    }
  }

  // De-duplicate while preserving order.
  const seen = new Set<string>();
  const deduped: NormalizedReadEvent[] = [];
  for (const event of events) {
    const key =
      event.kind === "deliveryId"
        ? `d:${event.deliveryId}`
        : event.kind === "providerMessageId"
          ? `p:${event.providerMessageId}`
          : `m:${event.phone}:${event.messageId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(event);
  }
  return deduped;
}

function safeEqualHex(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader) return false;
  const match = signatureHeader.match(/^sha256=([a-f0-9]{64})$/i);
  const provided = match?.[1]?.toLowerCase();
  if (!provided) return false;
  const expected = createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex")
    .toLowerCase();
  return safeEqualHex(provided, expected);
}

function isMetaWebhookPayload(payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  return (
    payload.object === "whatsapp_business_account" || Array.isArray(payload.entry)
  );
}

// --- Route handlers ---

/**
 * GET /api/whatsapp/events
 * Meta webhook verification (hub.challenge).
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const container = getContainer();
    const url = new URL(request.url);
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    // Only act as verification endpoint when hub params are present.
    if (mode === null && token === null && challenge === null) {
      return Response.json({ ok: true }, { status: 200 });
    }

    const expectedToken = container.config.whatsapp.meta.verifyToken;
    if (
      mode !== "subscribe" ||
      !token ||
      !challenge ||
      !expectedToken ||
      token !== expectedToken
    ) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    console.error("[whatsapp/events] GET error", error);
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

/**
 * POST /api/whatsapp/events
 * Receives Meta status webhooks and local/simulator read events.
 * Normalizes payload and marks matching deliveries as read (idempotent).
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const container = getContainer();
    const rawBody = await request.text();

    let payload: unknown;
    try {
      payload = rawBody.trim() === "" ? {} : (JSON.parse(rawBody) as unknown);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    // Verify Meta signature when app secret is configured. This protects real webhook
    // calls. For local/simulator payloads (no Meta signature) we skip verification
    // when the payload is not a Meta webhook shape AND no signature header is present.
    const appSecret = container.config.whatsapp.meta.appSecret;
    const signatureHeader = request.headers.get("x-hub-signature-256");
    const metaShape = isMetaWebhookPayload(payload);
    if (appSecret) {
      const mustVerify = metaShape || signatureHeader !== null;
      if (mustVerify && !verifyMetaSignature(rawBody, signatureHeader, appSecret)) {
        return Response.json({ error: "Invalid signature" }, { status: 401 });
      }
    }

    // Local/simulator (non-Meta) payloads are mutating; require explicit auth so
    // public callers cannot mark deliveries as read in non-local environments.
    // Meta-shaped webhooks follow the Meta verification path above.
    if (!metaShape) {
      const isLocalProvider = container.config.whatsapp.provider === "local";
      const isDesktopMode = container.config.runtime?.desktopMode === true;
      if (!isLocalProvider && !isDesktopMode) {
        const providedSecret = extractProvidedSecret(request);
        const expectedSecret = container.config.cron.secret;
        if (
          !providedSecret ||
          !expectedSecret ||
          !safeEqualSecret(providedSecret, expectedSecret)
        ) {
          return Response.json(
            {
              error:
                "Unauthorized. Local webhook payloads require WHATSAPP_PROVIDER=local, desktop local mode, or a valid shared secret.",
            },
            { status: 401 },
          );
        }
      }
    }

    const events = normalizeReadEvents(payload);

    let processed = 0;
    let marked = 0;
    let alreadyRead = 0;
    let notFound = 0;

    for (const event of events) {
      let deliveryId: string | null = null;
      let readSource: string | null = null;
      let readNote: string | null = null;

      if (event.kind === "deliveryId") {
        deliveryId = event.deliveryId;
      } else if (event.kind === "providerMessageId") {
        const found = await container.deliveryLookup.findByProviderMessageId(
          event.providerMessageId,
        );
        deliveryId = found?.id ?? null;
        if (!deliveryId) {
          // Unknown provider message id: safe no-op (idempotent / duplicate / stale webhook).
          processed += 1;
          notFound += 1;
          console.info("[whatsapp/events] read event ignored (unknown provider message id)", {
            providerMessageId: event.providerMessageId,
          });
          continue;
        }
      } else {
        // inboundUserMessage: reply-as-read fallback.
        const inboundDigits = event.phone.replace(/[^\d]/g, "");
        const allUsers = await container.useCases.listUsers.execute({});
        const matchedUser = allUsers.find(
          (u) => (u.whatsapp_phone ?? "").replace(/[^\d]/g, "") === inboundDigits,
        );
        if (!matchedUser) {
          processed += 1;
          notFound += 1;
          console.info("[whatsapp/events] inbound reply ignored (unknown user)", {
            phone: event.phone,
            messageId: event.messageId,
          });
          continue;
        }
        const candidate = await container.deliveryLookup.findLatestUnreadSentByUserId(matchedUser.id);
        if (!candidate) {
          processed += 1;
          notFound += 1;
          console.info("[whatsapp/events] inbound reply ignored (no unread sent delivery)", {
            userId: matchedUser.id,
            phone: event.phone,
            messageId: event.messageId,
          });
          continue;
        }
        deliveryId = candidate.id;
        readSource = "USER_REPLY";
        readNote = "Marked as read from inbound WhatsApp reply (Meta webhook)";
      }

      const result = await container.useCases.markDeliveryRead.execute({
        deliveryId,
        ...(readSource ? { readSource } : {}),
        ...(readNote ? { readNote } : {}),
      });
      processed += 1;
      if (result.outcome === "MARKED_READ") marked += 1;
      else if (result.outcome === "ALREADY_READ") alreadyRead += 1;
      else notFound += 1;

      console.info("[whatsapp/events] read event processed", {
        deliveryId,
        outcome: result.outcome,
        changed: result.changed,
        transitionedToCompleted: result.transitionedToCompleted,
        readSource,
      });
    }

    console.info("[whatsapp/events] batch summary", {
      received: events.length,
      processed,
      marked,
      alreadyRead,
      notFound,
    });

    // Always 200 for accepted webhooks (including duplicates / no-op) to prevent retry storms.
    return Response.json(
      {
        ok: true,
        received: events.length,
        processed,
        marked,
        alreadyRead,
        notFound,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[whatsapp/events] POST error", {
      error: error instanceof Error ? error.message : String(error),
    });
    // Return 500 for unexpected internal errors (Meta may retry). MarkDeliveryRead is
    // idempotent, so retries are safe.
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
