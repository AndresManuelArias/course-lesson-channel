"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";

export type LessonFormState = {
  status: "idle" | "success" | "error";
  message: string;
  lessonId?: string;
};

export const initialLessonFormState: LessonFormState = {
  status: "idle",
  message: "",
};

const CONTENT_TYPES = ["audio", "video", "link"] as const;
type ContentType = (typeof CONTENT_TYPES)[number];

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

function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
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
  const mediaUrl = readString(formData, "media_url");
  const externalUrl = readString(formData, "external_url");
  const caption = readString(formData, "caption");

  if (!courseId) {
    return { status: "error", message: "Falta el identificador del curso." };
  }

  const contentType = parseContentType(contentTypeRaw);
  if (!contentType) {
    return {
      status: "error",
      message: "Selecciona un tipo de contenido válido (audio, video o enlace).",
    };
  }

  const orderIndex = parseOrderIndex(orderIndexRaw);
  if (!Number.isInteger(orderIndex) || orderIndex < 1) {
    return {
      status: "error",
      message: "El orden debe ser un número entero mayor o igual a 1.",
    };
  }

  try {
    const lesson = await getContainer().useCases.createLesson.execute({
      course_id: courseId,
      order_index: orderIndex,
      title,
      content_type: contentType,
      media_url: mediaUrl.trim() ? mediaUrl : null,
      external_url: externalUrl.trim() ? externalUrl : null,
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
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo crear la lección. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}
