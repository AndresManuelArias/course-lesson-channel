"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { runCatchUpDeliveriesAction, type CatchUpState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialState: CatchUpState = { status: "idle", message: "" };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>
      {pending ? "Ejecutando..." : "Enviar pendientes vencidas"}
    </button>
  );
}

export function CatchUpButton() {
  const [state, formAction] = useActionState<CatchUpState, FormData>(
    async (prev, formData) => {
      const result = await runCatchUpDeliveriesAction(prev, formData);
      playUiSound(result.status === "success" ? "success" : "error");
      return result;
    },
    initialState,
  );

  return (
    <form action={formAction} className="delivery-mark-read-form">
      <Submit />
      {state.status !== "idle" && (
        <p className={`field-hint ${state.status === "error" ? "text-danger" : ""}`} aria-live="polite">
          {state.message}
        </p>
      )}
    </form>
  );
}
