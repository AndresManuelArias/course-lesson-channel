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

export async function markDeliveryReadByUserReplyAction(
  _prevState: MarkReadState,
  formData: FormData,
): Promise<MarkReadState> {
  void _prevState;

  const deliveryId = formData.get("delivery_id");
  if (typeof deliveryId !== "string" || !deliveryId) {
    return { status: "error", message: "Falta el identificador de la entrega." };
  }

  try {
    const result = await getContainer().useCases.markDeliveryRead.execute({
      deliveryId,
      readSource: "USER_REPLY",
      readNote: "Marcada manualmente por respuesta del usuario (sin read receipt)",
    });

    revalidatePath("/deliveries");

    const statusNote = result.transitionedToCompleted
      ? " La inscripción pasó a COMPLETADA (era la última lección)."
      : result.outcome === "ALREADY_READ"
        ? " Esta entrega ya estaba marcada como leída."
        : " Se registró como leída por respuesta del usuario.";

    return {
      status: "success",
      message:
        result.outcome === "ALREADY_READ"
          ? `Lectura ya registrada.${statusNote}`
          : `Entrega marcada como leída por respuesta del usuario.${statusNote}`,
    };
  } catch (error) {
    return {
      status: "error",
      message: toUserErrorMessage(
        error,
        "No se pudo marcar la entrega como leída por respuesta.",
      ),
    };
  }
}

export type SendAndCompleteDeliveryState = {
  status: "idle" | "success" | "error";
  message: string;
};

export async function sendAndCompleteDeliveryAction(
  _prevState: SendAndCompleteDeliveryState,
  formData: FormData,
): Promise<SendAndCompleteDeliveryState> {
  void _prevState;

  const deliveryId = String(formData.get("deliveryId") ?? "").trim();
  if (!deliveryId) {
    return { status: "error", message: "Falta el identificador de la entrega." };
  }

  try {
    const result = await getContainer().useCases.sendAndCompleteDelivery.execute({
      deliveryId,
    });

    revalidatePath("/deliveries");

    const sentPart = result.sentNow ? "Envío ejecutado." : "La entrega ya estaba enviada.";
    const readPart = result.markedRead ? " Marcada como leída." : " Ya estaba leída.";
    const completePart = result.completed ? " Inscripción completada." : "";

    return {
      status: "success",
      message: `${sentPart}${readPart}${completePart}`.trim(),
    };
  } catch (error) {
    return { status: "error", message: toUserErrorMessage(error, "No se pudo enviar/completar la entrega.") };
  }
}

export type CatchUpState = {
  status: "idle" | "success" | "error";
  message: string;
};

export async function runCatchUpDeliveriesAction(
  _prevState: CatchUpState,
  _formData: FormData,
): Promise<CatchUpState> {
  void _prevState;
  void _formData;
  try {
    const result = await getContainer().useCases.runDailyLessonsCron.execute({
      dueNow: true,
      catchUp: true,
    });
    revalidatePath("/deliveries");
    return {
      status: "success",
      message: `Catch-up ejecutado: procesadas ${result.processed}, enviadas ${result.sent}, omitidas ${result.skipped}, completadas ${result.completed}, fallidas ${result.failed}.`,
    };
  } catch (error) {
    return { status: "error", message: toUserErrorMessage(error, "No se pudo ejecutar el catch-up.") };
  }
}
