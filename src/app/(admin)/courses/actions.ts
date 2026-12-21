"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";

export type CourseFormState = {
  status: "idle" | "success" | "error";
  message: string;
  courseId?: string;
};

export const initialCourseFormState: CourseFormState = {
  status: "idle",
  message: "",
};

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export async function createCourseAction(
  _prevState: CourseFormState,
  formData: FormData,
): Promise<CourseFormState> {
  void _prevState;

  const title = readString(formData, "title");
  const description = readString(formData, "description");
  const sendTimeLocal = readString(formData, "send_time_local");
  const isPublished = formData.get("is_published") === "on";

  try {
    const course = await getContainer().useCases.createCourse.execute({
      title,
      description,
      send_time_local: sendTimeLocal,
      is_published: isPublished,
    });

    revalidatePath("/courses");

    return {
      status: "success",
      message: `Curso "${course.title}" creado correctamente.`,
      courseId: course.id,
    };
  } catch (error) {
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo crear el curso. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}

export async function updateCourseAction(
  _prevState: CourseFormState,
  formData: FormData,
): Promise<CourseFormState> {
  void _prevState;

  const courseId = readString(formData, "courseId");
  const title = readString(formData, "title");
  const description = readString(formData, "description");
  const sendTimeLocal = readString(formData, "send_time_local");
  const isPublished = formData.get("is_published") === "on";

  if (!courseId) {
    return {
      status: "error",
      message: "Falta el identificador del curso.",
    };
  }

  try {
    const course = await getContainer().useCases.updateCourse.execute({
      courseId,
      title,
      description,
      send_time_local: sendTimeLocal,
      is_published: isPublished,
    });

    revalidatePath("/courses");

    return {
      status: "success",
      message: `Curso "${course.title}" actualizado.`,
      courseId: course.id,
    };
  } catch (error) {
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo actualizar el curso. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}

export async function setCoursePublishedAction(
  courseId: string,
  isPublished: boolean,
): Promise<{ ok: boolean; message: string }> {
  if (!courseId) {
    return { ok: false, message: "Falta el identificador del curso." };
  }

  try {
    const course = await getContainer().useCases.updateCourse.execute({
      courseId,
      is_published: isPublished,
    });

    revalidatePath("/courses");

    return {
      ok: true,
      message: isPublished
        ? `Curso "${course.title}" publicado.`
        : `Curso "${course.title}" movido a borrador.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: friendlyError(
        error,
        "No se pudo cambiar el estado de publicación.",
      ),
    };
  }
}
