"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { markDeliveryReadAction, type MarkReadState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialState: MarkReadState = { status: "idle", message: "" };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-secondary btn-sm mark-read-btn"
      disabled={pending}
      aria-label="Simular lectura en entorno local (HU-10)"
      title="Simulador local/dev: marca esta entrega como leída para probar bloqueo, avance y cierre"
    >
      {pending ? "Marcando lectura…" : "Simular lectura (dev)"}
    </button>
  );
}

export function MarkReadButton({
  deliveryId,
  viewed,
}: {
  deliveryId: string;
  viewed: boolean;
}) {
  const [state, formAction] = useActionState(markDeliveryReadAction, initialState);
  const lastMessage = useRef("");

  useEffect(() => {
    if (state.status === "idle" || state.message === lastMessage.current) return;
    lastMessage.current = state.message;
    playUiSound(state.status === "success" ? "success" : "error");
  }, [state]);

  const showSuccess = state.status === "success";

  // When revalidated after a successful mark-read, keep the confirmation visible
  // (component stays mounted because the page renders it for SENT/DELIVERED rows).
  if (viewed && !showSuccess) {
    return (
      <p className="delivery-read-note" aria-label="Lectura registrada">
        <span className="delivery-read-check" aria-hidden="true">
          ✓
        </span>
        Lectura registrada
      </p>
    );
  }

  return (
    <div className="mark-read-control">
      {!showSuccess ? (
        <form action={formAction}>
          <input type="hidden" name="delivery_id" value={deliveryId} />
          <Submit />
          <p className="mark-read-hint">Simula el webhook de lectura de WhatsApp.</p>
        </form>
      ) : null}
      {state.status === "error" ? (
        <p className="inline-error" role="alert">
          {state.message}
        </p>
      ) : null}
      {showSuccess ? (
        <p className="inline-success mark-read-success" role="status" aria-live="polite">
          <span className="mark-read-success-icon" aria-hidden="true">
            ✓
          </span>
          <span>{state.message}</span>
        </p>
      ) : null}
    </div>
  );
}
