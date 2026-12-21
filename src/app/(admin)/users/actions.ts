"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";
import { toUserErrorMessage } from "../_lib/errors";

export type UserFormState = {
  status: "idle" | "success" | "error";
  message: string;
  userId?: string;
};

export type EnrollFormState = {
  status: "idle" | "success" | "error";
  message: string;
};

export type UnenrollFormState = {
  status: "idle" | "success" | "error";
  message: string;
};

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function isValidTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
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

  if (timezone.trim() && !isValidTimezone(timezone.trim())) {
    return {
      status: "error",
      message: "Zona horaria inválida. Usa un identificador IANA, por ejemplo America/Bogota.",
    };
  }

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
      message: toUserErrorMessage(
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
      message: toUserErrorMessage(
        error,
        "No se pudo inscribir al usuario. Verifica que no esté ya inscrito en ese curso.",
      ),
    };
  }
}

export async function unenrollUserAction(
  _prevState: UnenrollFormState,
  formData: FormData,
): Promise<UnenrollFormState> {
  void _prevState;

  const enrollmentId = readString(formData, "enrollment_id").trim();
  const userId = readString(formData, "user_id").trim();
  const courseId = readString(formData, "course_id").trim();

  if (!enrollmentId && !(userId && courseId)) {
    return {
      status: "error",
      message: "No se pudo identificar la inscripción a eliminar.",
    };
  }

  try {
    await getContainer().useCases.unenrollUserFromCourse.execute({
      enrollmentId: enrollmentId || undefined,
      userId: userId || undefined,
      courseId: courseId || undefined,
    });

    revalidatePath("/users");
    revalidatePath("/deliveries");

    return {
      status: "success",
      message: "Inscripción eliminada. El usuario ya no recibirá este curso.",
    };
  } catch (error) {
    return {
      status: "error",
      message: toUserErrorMessage(
        error,
        "No se pudo quitar la inscripción. Intenta de nuevo.",
      ),
    };
  }
}
