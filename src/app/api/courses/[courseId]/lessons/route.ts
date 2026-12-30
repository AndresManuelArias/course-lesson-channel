import { timingSafeEqual } from "node:crypto";

import { LessonContentType } from "@/domain/entities";
import { getContainer } from "@/infrastructure/container";

function safeEqualSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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

  const adminSecret = request.headers.get("x-admin-secret")?.trim();
  if (adminSecret) return adminSecret;

  return null;
}

function isAuthorized(request: Request): boolean {
  const container = getContainer();
  if (container.config.nodeEnv === "development") return true;
  if (container.config.runtime.desktopMode) return true;

  const provided = extractProvidedSecret(request);
  const expected = container.config.cron.secret;
  if (!provided || !expected) return false;
  return safeEqualSecret(provided, expected);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseContentType(value: unknown): LessonContentType | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  const allowed = Object.values(LessonContentType) as string[];
  return allowed.includes(v) ? (v as LessonContentType) : null;
}

type RouteContext = { params: Promise<{ courseId: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    if (!isAuthorized(request)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { courseId } = await context.params;
    if (!courseId || typeof courseId !== "string") {
      return Response.json({ error: "Missing courseId" }, { status: 400 });
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return Response.json(
        { error: "Content-Type must be application/json" },
        { status: 415 },
      );
    }

    let body: unknown;
    try {
      body = (await request.json()) as unknown;
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (!isRecord(body)) {
      return Response.json(
        { error: "Invalid request body. Expected a JSON object." },
        { status: 400 },
      );
    }

    const lessonContentType = parseContentType(body.content_type);
    if (!lessonContentType) {
      return Response.json(
        {
          error:
            "Invalid content_type. Expected one of: audio, video, image, document, link",
        },
        { status: 400 },
      );
    }

    const title = typeof body.title === "string" ? body.title : "";
    const orderIndex = typeof body.order_index === "number" ? body.order_index : NaN;
    const mediaUrl =
      typeof body.media_url === "string" ? body.media_url : body.media_url === null ? null : undefined;
    const externalUrl =
      typeof body.external_url === "string"
        ? body.external_url
        : body.external_url === null
          ? null
          : undefined;
    const caption =
      typeof body.caption === "string" ? body.caption : body.caption === null ? null : undefined;

    const container = getContainer();
    const lesson = await container.useCases.createLesson.execute({
      course_id: courseId,
      order_index: orderIndex,
      title,
      content_type: lessonContentType,
      media_url: mediaUrl,
      external_url: externalUrl,
      caption,
    });

    return Response.json({ lesson }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    const isNotFound = message.includes("not found") || message.includes("Not found");
    const isValidation =
      message.includes("required") ||
      message.includes("Invalid") ||
      message.includes("must be") ||
      message.includes("already exists");
    return Response.json(
      { error: message },
      { status: isNotFound ? 404 : isValidation ? 400 : 500 },
    );
  }
}
