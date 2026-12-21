"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";
import { toUserErrorMessage } from "../_lib/errors";

export type MarkReadState = {
  status: "idle" | "success" | "error";
  message: string;
};

function isReadSimulatorEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_ENABLE_READ_SIMULATOR === "true" ||
    process.env.NODE_ENV !== "production"
  );
}

export async function markDeliveryReadAction(
  _prevState: MarkReadState,
  formData: FormData,
): Promise<MarkReadState> {
  void _prevState;

  if (!isReadSimulatorEnabled()) {
    return {
      status: "error",
      message:
        "El simulador de lectura está deshabilitado en este entorno. Actívalo con NEXT_PUBLIC_ENABLE_READ_SIMULATOR=true.",
    };
  }

  const deliveryId = formData.get("delivery_id");
  if (typeof deliveryId !== "string" || !deliveryId) {
    return { status: "error", message: "Falta el identificador de la entrega." };
  }

  try {
    const result = await getContainer().useCases.markDeliveryRead.execute({
      deliveryId,
    });

    revalidatePath("/deliveries");

    const statusNote = result.transitionedToCompleted
      ? " La inscripción pasó a COMPLETADA (era la última lección). El curso quedó cerrado para este usuario."
      : result.outcome === "ALREADY_READ"
        ? " Esta entrega ya estaba marcada como leída. No hubo cambios de estado."
        : result.completed
          ? " La inscripción ya estaba COMPLETADA."
          : " El bloqueo de lectura quedó liberado: la próxima ejecución del cron podrá avanzar a la siguiente lección.";

    return {
      status: "success",
      message:
        result.outcome === "ALREADY_READ"
          ? `Lectura ya registrada.${statusNote}`
          : `Entrega marcada como leída.${statusNote}`,
    };
  } catch (error) {
    return {
      status: "error",
      message: toUserErrorMessage(
        error,
        "No se pudo marcar la entrega como leída.",
      ),
    };
  }
}
