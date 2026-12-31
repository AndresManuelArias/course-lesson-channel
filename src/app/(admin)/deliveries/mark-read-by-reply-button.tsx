"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { markDeliveryReadByUserReplyAction, type MarkReadState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialState: MarkReadState = { status: "idle", message: "" };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-ghost btn-sm"
      disabled={pending}
      aria-label="Marcar como leída por respuesta del usuario"
      title="Usar cuando el usuario respondió por WhatsApp pero no llegó confirmación de lectura"
    >
      {pending ? "Marcando…" : "Marcar leída (respuesta)"}
    </button>
  );
}

export function MarkReadByReplyButton({
  deliveryId,
  viewed,
}: {
  deliveryId: string;
  viewed: boolean;
}) {
  const [state, formAction] = useActionState(markDeliveryReadByUserReplyAction, initialState);
  const lastMessage = useRef("");

  useEffect(() => {
    if (state.status === "idle" || state.message === lastMessage.current) return;
    lastMessage.current = state.message;
    playUiSound(state.status === "success" ? "success" : "error");
  }, [state]);

  if (viewed && state.status !== "success") return null;

  return (
    <div className="mark-read-control">
      {!viewed && state.status !== "success" ? (
        <form action={formAction}>
          <input type="hidden" name="delivery_id" value={deliveryId} />
          <Submit />
        </form>
      ) : null}
      {state.status === "error" ? (
        <p className="inline-error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === "success" ? (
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
