"use server";

import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";
import { getLessonsUploadsDir } from "@/infrastructure/paths";
import { toUserErrorMessage } from "../../../_lib/errors";

export type LessonFormState = {
  status: "idle" | "success" | "error";
  message: string;
  lessonId?: string;
};

export type LessonDeleteState = {
  status: "idle" | "success" | "error";
  message: string;
};

const CONTENT_TYPES = ["audio", "video", "image", "document", "link"] as const;
type ContentType = (typeof CONTENT_TYPES)[number];

const requireFromProject = createRequire(
  path.join(process.cwd(), "package.json"),
);
const ffmpegPath = requireFromProject("ffmpeg-static") as string | null;

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function parseOrderIndex(value: string): number {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  return Number(trimmed);
}

function parseContentType(value: string): ContentType | null {
  if (CONTENT_TYPES.includes(value as ContentType)) return value as ContentType;
  return null;
}


function safeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.length > 80 ? base.slice(-80) : base || "archivo";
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

async function convertWebmToMp4(
  inputPath: string,
  outputPath: string,
): Promise<void> {
  const executable = ffmpegPath;
  if (!executable) {
    throw new Error("ffmpeg-static did not provide a binary for this platform.");
  }

  await new Promise<void>((resolve, reject) => {
    execFile(
      executable,
      [
        "-y",
        "-i",
        inputPath,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        outputPath,
      ],
      { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        reject(
          new Error(
            `WebM conversion failed: ${stderr.trim() || error.message}`,
          ),
        );
      },
    );
  });
}

export async function createLessonAction(
  _prevState: LessonFormState,
  formData: FormData,
): Promise<LessonFormState> {
  void _prevState;

  const courseId = readString(formData, "courseId");
  const title = readString(formData, "title");
  const contentTypeRaw = readString(formData, "content_type");
  const orderIndexRaw = readString(formData, "order_index");
  const mediaUrlInput = readString(formData, "media_url").trim();
  const externalUrlInput = readString(formData, "external_url").trim();
  const caption = readString(formData, "caption");
  const fileValue = formData.get("resource_file");
  const file =
    fileValue instanceof File && fileValue.size > 0 ? fileValue : null;

  if (!courseId) {
    return { status: "error", message: "Falta el identificador del curso." };
  }

  const contentType = parseContentType(contentTypeRaw);
  if (!contentType) {
    return {
      status: "error",
      message: "Selecciona el tipo de contenido con el botón + (documento, foto/video, audio o enlace).",
    };
  }

  const orderIndex = parseOrderIndex(orderIndexRaw);
  if (!Number.isInteger(orderIndex) || orderIndex < 1) {
    return {
      status: "error",
      message: "El orden debe ser un número entero mayor o igual a 1.",
    };
  }

  if (file && contentType !== "link") {
    const mime = file.type.toLowerCase();
    const ext = path.extname(file.name).toLowerCase();
    const isAudio = mime.startsWith("audio/") || (contentType === "audio" && (ext === ".mp4" || mime === "video/mp4"));
    const isVideo = mime.startsWith("video/") || [".mp4",".mov",".webm",".mkv",".avi"].includes(ext);
    const isImage = mime.startsWith("image/");
    if (contentType === "audio" && !isAudio) {
      return { status: "error", message: "El archivo seleccionado no es un audio válido." };
    }
    if (contentType === "video" && !isVideo) {
      return { status: "error", message: "El archivo seleccionado no es un video válido." };
    }
    if (contentType === "image" && !isImage) {
      return { status: "error", message: "El archivo seleccionado no es una imagen válida." };
    }
    // document: allow common doc mime types / extensions; keep permissive.
  }

  if (!file && contentType !== "link" && !mediaUrlInput && !externalUrlInput) {
    return { status: "error", message: "Selecciona un archivo o proporciona una URL para la lección." };
  }
  if (contentType === "link" && !externalUrlInput && !mediaUrlInput) {
    return { status: "error", message: "Agrega la URL del enlace." };
  }

  try {
    let uploadedUrl: string | null = null;
    if (file) {
      uploadedUrl = await saveUploadedFile(file);
    }

    const mediaUrl =
      contentType === "link"
        ? mediaUrlInput || uploadedUrl
        : uploadedUrl || mediaUrlInput;
    const externalUrl = externalUrlInput || (contentType === "link" ? uploadedUrl : null);

    const lesson = await getContainer().useCases.createLesson.execute({
      course_id: courseId,
      order_index: orderIndex,
      title,
      content_type: contentType,
      media_url: mediaUrl ? mediaUrl : null,
      external_url: externalUrl ? externalUrl : null,
      caption: caption.trim() ? caption : null,
    });

    revalidatePath(`/courses/${courseId}/lessons`);
    revalidatePath("/courses");

    return {
      status: "success",
      message: `Lección ${lesson.order_index} "${lesson.title}" creada correctamente.`,
      lessonId: lesson.id,
    };
  } catch (error) {
    console.error("[lessons/create] action failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      status: "error",
      message: toUserErrorMessage(
        error,
        "No se pudo crear la lección. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}

export async function updateLessonAction(
  _prevState: LessonFormState,
  formData: FormData,
): Promise<LessonFormState> {
  void _prevState;

  const lessonId = readString(formData, "lessonId");
  const courseId = readString(formData, "courseId");
  const title = readString(formData, "title");
  const contentTypeRaw = readString(formData, "content_type");
  const orderIndexRaw = readString(formData, "order_index");
  const mediaUrlInput = readString(formData, "media_url").trim();
  const externalUrlInput = readString(formData, "external_url").trim();
  const caption = readString(formData, "caption");
  const keepResource = readString(formData, "keep_resource") === "1";
  const fileValue = formData.get("resource_file");
  const file =
    fileValue instanceof File && fileValue.size > 0 ? fileValue : null;

  if (!lessonId || !courseId) {
    return { status: "error", message: "Falta el identificador de la lección." };
  }

  const contentType = parseContentType(contentTypeRaw);
  if (!contentType) {
    return {
      status: "error",
      message: "Selecciona un tipo de contenido válido.",
    };
  }

  const orderIndex = parseOrderIndex(orderIndexRaw);
  if (!Number.isInteger(orderIndex) || orderIndex < 1) {
    return {
      status: "error",
      message: "El orden debe ser un número entero mayor o igual a 1.",
    };
  }

  if (file && contentType !== "link") {
    const mime = file.type.toLowerCase();
    const ext = path.extname(file.name).toLowerCase();
    const isAudio = mime.startsWith("audio/") || (contentType === "audio" && (ext === ".mp4" || mime === "video/mp4"));
    const isVideo = mime.startsWith("video/") || [".mp4",".mov",".webm",".mkv",".avi"].includes(ext);
    const isImage = mime.startsWith("image/");
    if (contentType === "audio" && !isAudio) {
      return { status: "error", message: "El archivo seleccionado no es un audio válido." };
    }
    if (contentType === "video" && !isVideo) {
      return { status: "error", message: "El archivo seleccionado no es un video válido." };
    }
    if (contentType === "image" && !isImage) {
      return { status: "error", message: "El archivo seleccionado no es una imagen válida." };
    }
  }

  if (!keepResource) {
    if (!file && contentType !== "link" && !mediaUrlInput && !externalUrlInput) {
      return { status: "error", message: "Selecciona un archivo o proporciona una URL para la lección." };
    }
    if (contentType === "link" && !externalUrlInput && !mediaUrlInput) {
      return { status: "error", message: "Agrega la URL del enlace." };
    }
  }

  try {
    let mediaUrl: string | null | undefined = undefined;
    let externalUrl: string | null | undefined = undefined;

    if (!keepResource) {
      let uploadedUrl: string | null = null;
      if (file) {
        uploadedUrl = await saveUploadedFile(file);
      }
      mediaUrl =
        contentType === "link"
          ? (mediaUrlInput || uploadedUrl || null)
          : (uploadedUrl || mediaUrlInput || null);
      externalUrl = externalUrlInput || (contentType === "link" ? uploadedUrl : null);
    }

    const lesson = await getContainer().useCases.updateLesson.execute({
      lessonId,
      order_index: orderIndex,
      title,
      content_type: contentType,
      ...(keepResource
        ? {}
        : { media_url: mediaUrl ?? null, external_url: externalUrl ?? null }),
      caption: caption.trim() ? caption : null,
    });

    revalidatePath(`/courses/${courseId}/lessons`);
    revalidatePath("/courses");

    return {
      status: "success",
      message: `Lección ${lesson.order_index} "${lesson.title}" actualizada.`,
      lessonId: lesson.id,
    };
  } catch (error) {
    return {
      status: "error",
      message: toUserErrorMessage(
        error,
        "No se pudo actualizar la lección. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}

export async function deleteLessonAction(
  _prevState: LessonDeleteState,
  formData: FormData,
): Promise<LessonDeleteState> {
  void _prevState;

  const lessonId = readString(formData, "lessonId");
  const courseId = readString(formData, "courseId");
  const lessonTitle = readString(formData, "lessonTitle");

  if (!lessonId || !courseId) {
    return { status: "error", message: "Falta el identificador de la lección." };
  }

  try {
    await getContainer().useCases.deleteLesson.execute({ lessonId });

    revalidatePath(`/courses/${courseId}/lessons`);
    revalidatePath("/courses");

    return {
      status: "success",
      message: lessonTitle ? `Lección "${lessonTitle}" eliminada.` : "Lección eliminada.",
    };
  } catch (error) {
    return {
      status: "error",
      message: toUserErrorMessage(error, "No se pudo eliminar la lección."),
    };
  }
}
