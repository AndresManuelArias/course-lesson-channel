import { timingSafeEqual } from "node:crypto";

import { getContainer } from "@/infrastructure/container";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getUtcTodayDate(): string {
  // Default is explicit UTC day. Timezone/send-window eligibility is delegated to
  // the scheduler/use-case boundary (see RunDailyLessonsCronUseCase notes).
  return new Date().toISOString().slice(0, 10);
}

function isValidScheduledDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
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

  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  if (headerSecret) return headerSecret;

  return null;
}

async function readScheduledDateInput(
  request: Request,
): Promise<string | undefined> {
  const url = new URL(request.url);
  const fromQuery =
    url.searchParams.get("date") ?? url.searchParams.get("scheduledForDate");
  if (fromQuery !== null) return fromQuery;

  if (request.method !== "POST") return undefined;

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return undefined;

  const rawBody = await request.text();
  if (rawBody.trim() === "") return undefined;

  let body: unknown;
  try {
    body = JSON.parse(rawBody) as unknown;
  } catch {
    throw new SyntaxError("Invalid JSON body");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "__INVALID_SCHEDULED_DATE_BODY__";
  }

  const record = body as Record<string, unknown>;
  const hasDateField =
    Object.prototype.hasOwnProperty.call(record, "scheduledForDate") ||
    Object.prototype.hasOwnProperty.call(record, "date");
  if (!hasDateField) {
    return "__MISSING_SCHEDULED_DATE__";
  }

  const value = record.scheduledForDate ?? record.date;
  if (typeof value !== "string") return "__INVALID_SCHEDULED_DATE_TYPE__";
  return value;
}

async function handle(request: Request): Promise<Response> {
  try {
    const container = getContainer();

    const providedSecret = extractProvidedSecret(request);
    const expectedSecret = container.config.cron.secret;
    if (
      !providedSecret ||
      !safeEqualSecret(providedSecret, expectedSecret)
    ) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    let rawScheduledForDate: string | undefined;
    try {
      rawScheduledForDate = await readScheduledDateInput(request);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (
      rawScheduledForDate === "__INVALID_SCHEDULED_DATE_BODY__" ||
      rawScheduledForDate === "__MISSING_SCHEDULED_DATE__" ||
      rawScheduledForDate === "__INVALID_SCHEDULED_DATE_TYPE__"
    ) {
      return Response.json(
        {
          error:
            "Invalid request body. Expected JSON object with scheduledForDate/date (YYYY-MM-DD).",
        },
        { status: 400 },
      );
    }

    const scheduledForDate = (rawScheduledForDate ?? getUtcTodayDate()).trim();
    if (!isValidScheduledDate(scheduledForDate)) {
      return Response.json(
        {
          error:
            "Invalid scheduledForDate. Expected YYYY-MM-DD (UTC calendar date).",
        },
        { status: 400 },
      );
    }

    console.info("[cron/daily-lessons] invoking daily lessons cron", {
      scheduledForDate,
    });

    const result = await container.useCases.runDailyLessonsCron.execute({
      scheduledForDate,
    });

    console.info("[cron/daily-lessons] completed", {
      scheduledForDate: result.scheduledForDate,
      processed: result.processed,
      sent: result.sent,
      skipped: result.skipped,
      completed: result.completed,
      failed: result.failed,
    });

    return Response.json(result, { status: 200 });
  } catch (error) {
    console.error("[cron/daily-lessons] unexpected error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
