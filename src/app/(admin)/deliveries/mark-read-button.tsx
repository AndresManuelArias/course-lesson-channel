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
      className="btn btn-secondary btn-sm"
      disabled={pending}
      aria-label="Marcar entrega como leída (simulador)"
      title="Simula la lectura del usuario (HU-10)"
    >
      {pending ? "Marcando..." : "Marcar como leída"}
    </button>
  );
}

export function MarkReadButton({ deliveryId }: { deliveryId: string }) {
  const [state, formAction] = useActionState(markDeliveryReadAction, initialState);
  const lastMessage = useRef("");

  useEffect(() => {
    if (state.status === "idle" || state.message === lastMessage.current) return;
    lastMessage.current = state.message;
    playUiSound(state.status === "success" ? "success" : "error");
  }, [state]);

  return (
    <div className="mark-read-control">
      <form action={formAction}>
        <input type="hidden" name="delivery_id" value={deliveryId} />
        <Submit />
      </form>
      {state.status === "error" ? (
        <p className="inline-error" role="alert">
          {state.message}
        </p>
      ) : null}
      {state.status === "success" ? (
        <p className="inline-success" role="status" aria-live="polite">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
