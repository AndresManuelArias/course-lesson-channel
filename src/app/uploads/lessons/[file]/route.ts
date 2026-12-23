import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { connection } from "next/server";
import { getLessonsUploadsDir } from "@/infrastructure/paths";

const SAFE_FILE_NAME = /^[A-Za-z0-9._-]+$/;

function contentTypeFor(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".mp3":
      return "audio/mpeg";
    case ".m4a":
    case ".mp4a":
      return "audio/mp4";
    case ".ogg":
      return "audio/ogg";
    case ".wav":
      return "audio/wav";
    case ".mp4":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".mov":
      return "video/quicktime";
    case ".mkv":
      return "video/x-matroska";
    case ".avi":
      return "video/x-msvideo";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".pdf":
      return "application/pdf";
    case ".txt":
      return "text/plain; charset=utf-8";
    case ".doc":
      return "application/msword";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".xls":
      return "application/vnd.ms-excel";
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".ppt":
      return "application/vnd.ms-powerpoint";
    case ".pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case ".zip":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}

export function resolveLessonUploadPath(fileParam: string): string | null {
  const fileName = fileParam.trim();
  if (!fileName || !SAFE_FILE_NAME.test(fileName) || fileName === "." || fileName === "..") {
    return null;
  }
  // Disallow hidden dot-only tricks and ensure basename semantics.
  if (path.basename(fileName) !== fileName) return null;

  const candidates = [
    path.resolve(getLessonsUploadsDir()),
    path.resolve(process.cwd(), "public", "uploads", "lessons"),
  ];

  for (const uploadsDir of candidates) {
    const fullPath = path.resolve(uploadsDir, fileName);
    const uploadsPrefix = uploadsDir.endsWith(path.sep) ? uploadsDir : `${uploadsDir}${path.sep}`;
    if (!fullPath.startsWith(uploadsPrefix)) {
      return null;
    }
    // Prefer existing file; keep first candidate as default.
    if (existsSync(fullPath)) return fullPath;
  }

  const fallbackDir = path.resolve(getLessonsUploadsDir());
  return path.resolve(fallbackDir, fileName);
}

type RouteContext = {
  params: Promise<{ file: string }> | { file: string };
};

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  await connection();
  const params = await context.params;
  const fullPath = resolveLessonUploadPath(params.file ?? "");
  if (!fullPath) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const fileStat = await stat(fullPath);
    if (!fileStat.isFile()) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const stream = Readable.toWeb(createReadStream(fullPath)) as unknown as ReadableStream;
    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": contentTypeFor(path.basename(fullPath)),
        "Content-Length": String(fileStat.size),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "EISDIR") {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    throw error;
  }
}
