import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";

import { LessonContentType } from "@/domain/entities";
import { getContainer } from "@/infrastructure/container";
import { getLessonsUploadsDir } from "@/infrastructure/paths";

const requireFromProject = createRequire(path.join(process.cwd(), "package.json"));
const ffmpegPath = requireFromProject("ffmpeg-static") as string | null;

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

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asOptionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return typeof value === "string" ? value : undefined;
}

function safeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.length > 80 ? base.slice(-80) : base || "archivo";
}

async function convertWebmToMp4(inputPath: string, outputPath: string): Promise<void> {
  const executable = ffmpegPath;
  if (!executable) {
    throw new Error("ffmpeg-static did not provide a binary for this platform.");
  }

  await new Promise<void>((resolve, reject) => {
    execFile(
      executable,
      ["-y", "-i", inputPath, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart", outputPath],
      { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        reject(new Error(`WebM conversion failed: ${stderr.trim() || error.message}`));
      },
    );
  });
}

async function saveUploadedFile(file: File): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const dir = getLessonsUploadsDir();
  await mkdir(dir, { recursive: true });
  const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeFileName(file.name)}`;
  const fullPath = path.join(dir, fileName);
  await writeFile(fullPath, bytes);

  if (path.extname(fileName).toLowerCase() === ".webm") {
    const mp4FileName = fileName.replace(/\.webm$/i, ".mp4");
    const mp4FullPath = path.join(dir, mp4FileName);
    await convertWebmToMp4(fullPath, mp4FullPath);
    return `/uploads/lessons/${mp4FileName}`;
  }

  return `/uploads/lessons/${fileName}`;
}

type RouteContext = { params: Promise<{ courseId: string }> };

type ParsedLessonInput = {
  title: string;
  order_index: number;
  content_type: LessonContentType;
  media_url?: string | null;
  external_url?: string | null;
  caption?: string | null;
};

async function parseLessonInput(request: Request): Promise<ParsedLessonInput | { error: string; status: number }> {
  const contentTypeHeader = request.headers.get("content-type") ?? "";
  const isMultipart = contentTypeHeader.toLowerCase().includes("multipart/form-data");
  const isJson = contentTypeHeader.toLowerCase().includes("application/json");

  if (isMultipart) {
    const form = await request.formData();
    const contentType = parseContentType(form.get("content_type"));
    if (!contentType) {
      return { error: "Invalid content_type. Expected one of: audio, video, image, document, link", status: 400 };
    }

    const title = asString(form.get("title")) ?? "";
    const orderRaw = form.get("order_index");
    const orderIndex = typeof orderRaw === "string" ? Number(orderRaw) : typeof orderRaw === "number" ? orderRaw : NaN;
    const captionVal = form.get("caption");
    const caption = typeof captionVal === "string" ? captionVal : captionVal == null ? undefined : undefined;
    const externalVal = form.get("external_url");
    const mediaVal = form.get("media_url");

    const fileVal = form.get("file") ?? form.get("resource_file");
    const file = fileVal instanceof File && fileVal.size > 0 ? fileVal : null;

    let mediaUrl: string | null | undefined = typeof mediaVal === "string" ? mediaVal : undefined;
    let externalUrl: string | null | undefined = typeof externalVal === "string" ? externalVal : undefined;

    if (contentType === LessonContentType.LINK) {
      // For link lessons, external_url is the main target.
      externalUrl = typeof externalVal === "string" ? externalVal : externalUrl;
      mediaUrl = typeof mediaVal === "string" ? mediaVal : null;
    } else if (file) {
      mediaUrl = await saveUploadedFile(file);
      // Non-link lessons should not depend on external_url.
      externalUrl = externalUrl ?? null;
    }

    return {
      title,
      order_index: orderIndex,
      content_type: contentType,
      media_url: mediaUrl,
      external_url: externalUrl,
      caption,
    };
  }

  if (!isJson) {
    return { error: "Content-Type must be application/json or multipart/form-data", status: 415 };
  }

  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return { error: "Invalid JSON body", status: 400 };
  }

  if (!isRecord(body)) {
    return { error: "Invalid request body. Expected a JSON object.", status: 400 };
  }

  const contentType = parseContentType(body.content_type);
  if (!contentType) {
    return { error: "Invalid content_type. Expected one of: audio, video, image, document, link", status: 400 };
  }

  return {
    title: asString(body.title) ?? "",
    order_index: typeof body.order_index === "number" ? body.order_index : NaN,
    content_type: contentType,
    media_url: asOptionalString(body.media_url),
    external_url: asOptionalString(body.external_url),
    caption: asOptionalString(body.caption),
  };
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  try {
    if (!isAuthorized(request)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { courseId } = await context.params;
    if (!courseId || typeof courseId !== "string") {
      return Response.json({ error: "Missing courseId" }, { status: 400 });
    }

    const parsed = await parseLessonInput(request);
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: parsed.status });
    }

    const container = getContainer();
    const lesson = await container.useCases.createLesson.execute({
      course_id: courseId,
      order_index: parsed.order_index,
      title: parsed.title,
      content_type: parsed.content_type,
      media_url: parsed.media_url,
      external_url: parsed.external_url,
      caption: parsed.caption,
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
