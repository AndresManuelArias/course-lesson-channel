"use client";

import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import { enrollUserAction, type EnrollFormState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialState: EnrollFormState = {
  status: "idle",
  message: "",
};

export type EnrollUserOption = {
  id: string;
  name: string;
  whatsapp_phone: string;
  is_active: boolean;
};

export type EnrollCourseOption = {
  id: string;
  title: string;
  is_published: boolean;
};

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-primary"
      disabled={disabled || pending}
    >
      {pending ? "Inscribiendo..." : "Inscribir en curso"}
    </button>
  );
}

export function EnrollUserForm({
  users,
  courses,
}: {
  users: EnrollUserOption[];
  courses: EnrollCourseOption[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState<EnrollFormState, FormData>(
    async (prev, formData) => {
      const result = await enrollUserAction(prev, formData);
      if (result.status === "success") {
        formRef.current?.reset();
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialState,
  );

  const canEnroll = users.length > 0 && courses.length > 0;

  return (
    <section className="panel" aria-labelledby="enroll-user-title">
      <div className="panel-header">
        <div>
          <p className="page-eyebrow" style={{ marginBottom: 8 }}>
            Inscripción
          </p>
          <h2 className="panel-title" id="enroll-user-title">
            Inscribir usuario en un curso
          </h2>
          <p className="panel-sub">
            La inscripción se crea en estado <strong>ACTIVE</strong> y comienza
            en la lección <strong>1</strong>. El envío lo hará el cron cuando
            corresponda.
          </p>
        </div>
      </div>

      <div className="panel-body">
        {!canEnroll ? (
          <div className="notice notice-info" role="status">
            <span aria-hidden="true">i</span>
            <span>
              {users.length === 0 && courses.length === 0
                ? "Necesitas registrar al menos un usuario y tener un curso creado antes de inscribir."
                : users.length === 0
                  ? "Registra un usuario antes de crear una inscripción."
                  : "Crea un curso antes de inscribir usuarios."}
            </span>
          </div>
        ) : (
          <form ref={formRef} action={formAction} className="enroll-form">
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="enroll-user">
                  Usuario <span aria-hidden="true">*</span>
                </label>
                <select
                  id="enroll-user"
                  name="user_id"
                  className="select"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    Selecciona un usuario…
                  </option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} — {user.whatsapp_phone}
                      {!user.is_active ? " (inactivo)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="enroll-course">
                  Curso <span aria-hidden="true">*</span>
                </label>
                <select
                  id="enroll-course"
                  name="course_id"
                  className="select"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    Selecciona un curso…
                  </option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.title}
                      {course.is_published ? "" : " (borrador)"}
                    </option>
                  ))}
                </select>
                <p className="field-help">
                  Puedes inscribir en borradores; el envío depende de la
                  programación/configuración del curso.
                </p>
              </div>
            </div>

            {state.status !== "idle" && (
              <div
                className={`notice ${
                  state.status === "success" ? "notice-success" : "notice-error"
                }`}
                role={state.status === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                <span aria-hidden="true">
                  {state.status === "success" ? "✓" : "!"}
                </span>
                <span>{state.message}</span>
              </div>
            )}

            <div className="form-actions">
              <SubmitButton disabled={!canEnroll} />
              <p className="field-help" style={{ margin: 0 }}>
                Un usuario no puede inscribirse dos veces al mismo curso.
              </p>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
