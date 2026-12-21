"use server";

import { revalidatePath } from "next/cache";
import { getContainer } from "@/infrastructure/container";

export type MarkReadState = {
  status: "idle" | "success" | "error";
  message: string;
};

function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export async function markDeliveryReadAction(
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
    });

    revalidatePath("/deliveries");

    const statusNote = result.transitionedToCompleted
      ? " La inscripción se marcó como COMPLETADA (última lección)."
      : result.outcome === "ALREADY_READ"
        ? " La entrega ya estaba marcada como leída."
        : result.completed
          ? " La inscripción ya está COMPLETADA."
          : "";

    return {
      status: "success",
      message: `Entrega marcada como leída.${statusNote}`,
    };
  } catch (error) {
    return {
      status: "error",
      message: friendlyError(
        error,
        "No se pudo marcar la entrega como leída.",
      ),
    };
  }
}
