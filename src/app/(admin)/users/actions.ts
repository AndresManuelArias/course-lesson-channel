"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";

export type UserFormState = {
  status: "idle" | "success" | "error";
  message: string;
  userId?: string;
};

export type EnrollFormState = {
  status: "idle" | "success" | "error";
  message: string;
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

export async function registerUserAction(
  _prevState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  void _prevState;

  const name = readString(formData, "name");
  const whatsappPhone = readString(formData, "whatsapp_phone");
  const timezone = readString(formData, "timezone");
  const optedIn = formData.get("opted_in") === "on";
  const isActive = formData.get("is_active") === "on";

  try {
    const user = await getContainer().useCases.registerUser.execute({
      name,
      whatsapp_phone: whatsappPhone,
      timezone,
      opted_in: optedIn,
      is_active: isActive,
    });

    revalidatePath("/users");

    return {
      status: "success",
      message: `Usuario "${user.name}" registrado correctamente.`,
      userId: user.id,
    };
  } catch (error) {
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo registrar el usuario. Revisa los datos e intenta de nuevo.",
      ),
    };
  }
}

export async function enrollUserAction(
  _prevState: EnrollFormState,
  formData: FormData,
): Promise<EnrollFormState> {
  void _prevState;

  const userId = readString(formData, "user_id");
  const courseId = readString(formData, "course_id");

  if (!userId) {
    return { status: "error", message: "Selecciona un usuario." };
  }
  if (!courseId) {
    return { status: "error", message: "Selecciona un curso." };
  }

  try {
    await getContainer().useCases.enrollUserInCourse.execute({
      user_id: userId,
      course_id: courseId,
    });

    revalidatePath("/users");
    revalidatePath("/deliveries");

    return {
      status: "success",
      message:
        "Inscripción creada. El usuario inicia en la lección 1 con estado ACTIVE.",
    };
  } catch (error) {
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo inscribir al usuario. Verifica que no esté ya inscrito en ese curso.",
      ),
    };
  }
}
