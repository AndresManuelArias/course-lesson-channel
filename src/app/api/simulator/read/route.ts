import { timingSafeEqual } from "node:crypto";

import { getContainer } from "@/infrastructure/container";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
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

  // Convenience: reuse cron secret header name for local/manual testing.
  const cronSecret = request.headers.get("x-cron-secret")?.trim();
  if (cronSecret) return cronSecret;

  return null;
}

async function readDeliveryId(request: Request): Promise<{
  deliveryId?: string;
  invalidBody?: boolean;
  invalidType?: boolean;
}> {
  const url = new URL(request.url);
  const fromQuery = asNonEmptyString(url.searchParams.get("deliveryId"));
  if (fromQuery) return { deliveryId: fromQuery };

  const contentType = request.headers.get("content-type") ?? "";
  const hasJsonContentType = contentType.toLowerCase().includes("application/json");
  const rawBody = await request.text();
  if (rawBody.trim() === "") {
    return {};
  }
  if (!hasJsonContentType) {
    // Be forgiving for simple clients, but only when body is valid JSON object.
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    return { invalidBody: true };
  }

  if (!isRecord(parsed)) {
    return { invalidType: true };
  }

  const deliveryId = asNonEmptyString(parsed.deliveryId);
  return deliveryId ? { deliveryId } : {};
}

/**
 * POST /api/simulator/read
 *
 * Local simulator endpoint to mark a lesson delivery as read.
 * Thin handler: validates input/auth, calls MarkDeliveryRead use case.
 *
 * Safety guard:
 * - Allowed when WHATSAPP_PROVIDER=local (local simulator mode).
 * - Otherwise requires a secret matching CRON_SECRET via
 *   `Authorization: Bearer <secret>` or `x-simulator-secret: <secret>`.
 *
 * This makes local end-to-end testing frictionless while preventing accidental
 * public exposure in non-local environments.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const container = getContainer();

    const isLocalProvider = container.config.whatsapp.provider === "local";
    const isDesktopMode = container.config.runtime?.desktopMode === true;
    if (!isLocalProvider && !isDesktopMode) {
      const providedSecret = extractProvidedSecret(request);
      const expectedSecret = container.config.cron.secret;
      if (!providedSecret || !safeEqualSecret(providedSecret, expectedSecret)) {
        return Response.json(
          {
            error:
              "Unauthorized. Simulator endpoint requires WHATSAPP_PROVIDER=local, desktop local mode, or a valid simulator secret.",
          },
          { status: 401 },
        );
      }
    }

    let input: { deliveryId?: string; invalidBody?: boolean; invalidType?: boolean };
    try {
      input = await readDeliveryId(request);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (input.invalidBody) {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (input.invalidType) {
      return Response.json(
        { error: "Request body must be a JSON object" },
        { status: 400 },
      );
    }
    if (!input.deliveryId) {
      return Response.json(
        {
          error:
            "Missing deliveryId. Provide it as JSON body {\"deliveryId\":\"...\"} or ?deliveryId=...",
        },
        { status: 400 },
      );
    }

    const result = await container.useCases.markDeliveryRead.execute({
      deliveryId: input.deliveryId,
    });

    console.info("[simulator/read] mark read result", {
      deliveryId: input.deliveryId,
      outcome: result.outcome,
      changed: result.changed,
      transitionedToCompleted: result.transitionedToCompleted,
    });

    if (result.outcome === "DELIVERY_NOT_FOUND") {
      return Response.json(
        {
          ok: false,
          outcome: result.outcome,
          deliveryId: input.deliveryId,
          changed: false,
          completed: false,
          transitionedToCompleted: false,
        },
        { status: 404 },
      );
    }

    return Response.json(
      {
        ok: true,
        outcome: result.outcome,
        deliveryId: result.delivery?.id ?? input.deliveryId,
        changed: result.changed,
        completed: result.completed,
        transitionedToCompleted: result.transitionedToCompleted,
        enrollmentId: result.delivery?.enrollment_id ?? null,
        lessonId: result.delivery?.lesson_id ?? null,
        viewedAt: result.delivery?.viewed_at ?? null,
        enrollmentStatus: result.enrollment?.status ?? null,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[simulator/read] POST error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
