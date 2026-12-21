"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import TimePicker from "react-time-picker";
import "react-time-picker/dist/TimePicker.css";
import "react-clock/dist/Clock.css";
import { createCourseAction, type CourseFormState } from "./actions";
import { playUiSound } from "../sound-ui";

const initialCourseFormState: CourseFormState = {
  status: "idle",
  message: "",
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? "Creando curso..." : "Crear curso"}
    </button>
  );
}

export function CourseCreateForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [sendTime, setSendTime] = useState<string | null>("08:00");
  const [state, formAction] = useActionState<CourseFormState, FormData>(
    async (prev, formData) => {
      const result = await createCourseAction(prev, formData);
      if (result.status === "success") {
        formRef.current?.reset();
        setSendTime("08:00");
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialCourseFormState,
  );

  return (
    <section className="panel" aria-labelledby="create-course-title">
      <div className="panel-header">
        <div>
          <p className="page-eyebrow" style={{ marginBottom: 8 }}>
            Nuevo curso
          </p>
          <h2 className="panel-title" id="create-course-title">
            Crear curso
          </h2>
          <p className="panel-sub">
            Define la información base y la hora local de envío. Podrás editarlo
            o publicarlo cuando esté listo.
          </p>
        </div>
      </div>

      <div className="panel-body">
        <form ref={formRef} action={formAction} className="course-form">
          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="course-title">
                Título <span aria-hidden="true">*</span>
              </label>
              <input
                id="course-title"
                name="title"
                type="text"
                className="input"
                placeholder="Ej. Fundamentos de la fe"
                required
                maxLength={120}
                autoComplete="off"
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="course-send-time">
                Hora de envío local <span aria-hidden="true">*</span>
              </label>
              <div className="time-picker-wrap">
                <TimePicker
                  id="course-send-time"
                  name="send_time_local"
                  value={sendTime}
                  onChange={(value) => setSendTime((value as string | null) ?? "08:00")}
                  format="HH:mm"
                  disableClock={false}
                  clearIcon={null}
                  clockIcon={null}
                  required
                  className="time-picker"
                />
              </div>
              <div className="time-presets" aria-label="Horas sugeridas">
                {["06:00","07:00","08:00","09:00","12:00","18:00","20:00"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`time-preset-btn ${sendTime === t ? "active" : ""}`}
                    onClick={() => { setSendTime(t); playUiSound("tap"); }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <p className="field-help">
                Selecciona una hora sugerida o ajústala manualmente (24h).
              </p>
            </div>

            <div className="field full">
              <label className="label" htmlFor="course-description">
                Descripción{" "}
                <span className="label-hint">(opcional)</span>
              </label>
              <textarea
                id="course-description"
                name="description"
                className="textarea"
                placeholder="¿De qué trata este curso y qué recibirá el alumno?"
                maxLength={500}
                rows={3}
              />
            </div>

            <div className="field full">
              <label className="checkbox-row" htmlFor="course-published">
                <input
                  id="course-published"
                  name="is_published"
                  type="checkbox"
                />
                <span>
                  Publicar curso ahora
                  <small>
                    Si no lo marcas, se guardará como borrador.
                  </small>
                </span>
              </label>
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
            <SubmitButton />
            <p className="field-help" style={{ margin: 0 }}>
              <span aria-hidden="true">*</span> Campos obligatorios.
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
