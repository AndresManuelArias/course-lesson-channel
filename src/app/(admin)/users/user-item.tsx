"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { deleteUserAction, updateUserAction, type DeleteUserState, type UpdateUserState } from "./actions";
import { playUiSound } from "../sound-ui";

type Props = {
  user: {
    id: string;
    name: string;
    whatsapp_phone: string;
    timezone: string;
    opted_in: boolean;
    is_active: boolean;
    created_at: string;
  };
};

const initialUpdate: UpdateUserState = { status: "idle", message: "" };
const initialDelete: DeleteUserState = { status: "idle", message: "" };

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>{pending ? "Guardando..." : "Guardar cambios"}</button>;
}

function DeleteButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-danger btn-sm" disabled={pending}>{pending ? "Eliminando..." : "Eliminar"}</button>;
}

export function UserItem({ user }: Props) {
  const [editing, setEditing] = useState(false);
  const [updateState, updateAction] = useActionState<UpdateUserState, FormData>(async (prev, fd) => {
    const result = await updateUserAction(prev, fd);
    playUiSound(result.status === "success" ? "success" : "error");
    if (result.status === "success") setEditing(false);
    return result;
  }, initialUpdate);
  const [deleteState, deleteAction] = useActionState<DeleteUserState, FormData>(async (prev, fd) => {
    if (!window.confirm(`¿Eliminar al usuario "${user.name}"? También se eliminarán sus inscripciones y entregas asociadas.`)) {
      return prev;
    }
    const result = await deleteUserAction(prev, fd);
    playUiSound(result.status === "success" ? "success" : "error");
    return result;
  }, initialDelete);

  return (
    <article className="course-card" aria-label={`Usuario ${user.name}`}>
      <div className="course-card-top">
        <div className="course-card-main">
          <div className="course-title-row">
            <h3 className="course-title">{user.name}</h3>
            <span className={`badge ${user.is_active ? "badge-published" : "badge-draft"}`}>
              <span className="badge-dot" aria-hidden="true" />
              {user.is_active ? "Activo" : "Inactivo"}
            </span>
            <span className={`badge ${user.opted_in ? "badge-published" : "badge-draft"}`}>
              <span className="badge-dot" aria-hidden="true" />
              {user.opted_in ? "Opt-in" : "Sin opt-in"}
            </span>
          </div>

          <div className="course-meta" style={{ marginTop: 10 }}>
            <span className="meta-item"><span>WhatsApp: <strong>{user.whatsapp_phone}</strong></span></span>
            <span className="meta-item"><span>Zona horaria: <strong>{user.timezone}</strong></span></span>
            <span className="meta-item"><span>Registrado: <strong>{user.created_at}</strong></span></span>
          </div>

          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing((v) => !v)}>
              {editing ? "Cancelar edición" : "Editar"}
            </button>
            <form action={deleteAction}>
              <input type="hidden" name="userId" value={user.id} />
              <DeleteButton />
            </form>
          </div>

          {deleteState.status === "error" && (
            <p className="inline-feedback inline-error" role="alert">{deleteState.message}</p>
          )}

          {editing && (
            <form action={updateAction} style={{ marginTop: 14, display: "grid", gap: 10 }}>
              <input type="hidden" name="userId" value={user.id} />
              <label className="field">
                <span className="field-label">Nombre</span>
                <input className="input" name="name" defaultValue={user.name} required />
              </label>
              <label className="field">
                <span className="field-label">WhatsApp</span>
                <input className="input" name="whatsapp_phone" defaultValue={user.whatsapp_phone} required />
              </label>
              <label className="field">
                <span className="field-label">Zona horaria (IANA)</span>
                <input className="input" name="timezone" defaultValue={user.timezone} required />
              </label>
              <label className="field">
                <span className="field-label">Estado</span>
                <select className="input" name="status" defaultValue={user.is_active ? "active" : "inactive"}>
                  <option value="active">Activo</option>
                  <option value="inactive">Inactivo</option>
                </select>
              </label>
              <label className="field" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" name="opted_in" defaultChecked={user.opted_in} />
                <span className="field-label" style={{ margin: 0 }}>Opt-in WhatsApp</span>
              </label>

              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <SaveButton />
                {updateState.status !== "idle" && (
                  <p className={`inline-feedback ${updateState.status === "error" ? "inline-error" : "inline-success"}`} role={updateState.status === "error" ? "alert" : "status"}>
                    {updateState.message}
                  </p>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </article>
  );
}
