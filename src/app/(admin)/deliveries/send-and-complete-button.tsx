"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { sendAndCompleteDeliveryAction, type SendAndCompleteDeliveryState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialState: SendAndCompleteDeliveryState = { status: "idle", message: "" };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
      {pending ? "Procesando..." : "Enviar y completar"}
    </button>
  );
}

export function SendAndCompleteButton({ deliveryId }: { deliveryId: string }) {
  const [state, formAction] = useActionState<SendAndCompleteDeliveryState, FormData>(
    async (prev, formData) => {
      const result = await sendAndCompleteDeliveryAction(prev, formData);
      playUiSound(result.status === "success" ? "success" : "error");
      return result;
    },
    initialState,
  );

  return (
    <form action={formAction} className="delivery-mark-read-form">
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <Submit />
      {state.status !== "idle" && (
        <p className={`field-hint ${state.status === "error" ? "text-danger" : ""}`} aria-live="polite">
          {state.message}
        </p>
      )}
    </form>
  );
}
