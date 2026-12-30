import { timingSafeEqual } from "node:crypto";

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
  // Local/dev and desktop-local convenience (same policy style as other admin-local endpoints).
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

export async function GET(request: Request): Promise<Response> {
  try {
    if (!isAuthorized(request)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const container = getContainer();
    const courses = await container.useCases.listCourses.execute({});
    return Response.json({ courses }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!isAuthorized(request)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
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

    const title = typeof body.title === "string" ? body.title : "";
    const description = typeof body.description === "string" ? body.description : "";
    const sendTimeLocal =
      typeof body.send_time_local === "string" ? body.send_time_local : "";
    const isPublished =
      typeof body.is_published === "boolean" ? body.is_published : undefined;

    const container = getContainer();
    const course = await container.useCases.createCourse.execute({
      title,
      description,
      send_time_local: sendTimeLocal,
      is_published: isPublished,
    });

    return Response.json({ course }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    const isValidation =
      message.includes("required") || message.includes("Invalid");
    return Response.json(
      { error: message },
      { status: isValidation ? 400 : 500 },
    );
  }
}
