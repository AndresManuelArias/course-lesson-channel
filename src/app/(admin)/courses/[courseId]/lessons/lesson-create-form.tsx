"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { createLessonAction, type LessonFormState } from "./actions";
import { playUiSound } from "../../../sound-ui";

const initialLessonFormState: LessonFormState = {
  status: "idle",
  message: "",
};

type ContentType = "audio" | "video" | "link";

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  audio: "Audio",
  video: "Video",
  link: "Enlace",
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? "Agregando lección..." : "Agregar lección"}
    </button>
  );
}

export function LessonCreateForm({
  courseId,
  suggestedOrderIndex,
}: {
  courseId: string;
  suggestedOrderIndex: number;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [contentType, setContentType] = useState<ContentType>("audio");

  const [state, formAction] = useActionState<LessonFormState, FormData>(
    async (prev, formData) => {
      const result = await createLessonAction(prev, formData);
      if (result.status === "success") {
        formRef.current?.reset();
        // Keep the chosen type but bump the suggested order for the next entry.
        const currentOrder = Number(formData.get("order_index"));
        if (Number.isFinite(currentOrder) && formRef.current) {
          const orderInput = formRef.current.elements.namedItem(
            "order_index",
          ) as HTMLInputElement | null;
          if (orderInput) orderInput.value = String(currentOrder + 1);
        }
        // Restore content type select visual state after reset.
        const typeInput = formRef.current?.elements.namedItem(
          "content_type",
        ) as HTMLSelectElement | null;
        if (typeInput) typeInput.value = contentType;
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialLessonFormState,
  );

  const resourceLabel =
    contentType === "link" ? "URL del enlace" : "URL del archivo (opcional)";
  const resourceName = contentType === "link" ? "external_url" : "media_url";
  const resourcePlaceholder =
    contentType === "link"
      ? "https://ejemplo.com/recurso"
      : "https://... (o sube un archivo desde tu equipo)";
  const resourceHelp =
    contentType === "link"
      ? "Enlace externo que el alumno abrirá."
      : "Puedes pegar una URL o subir un archivo desde tu equipo.";
  const fileAccept =
    contentType === "audio"
      ? "audio/*"
      : contentType === "video"
        ? "video/*"
        : "audio/*,video/*";

  return (
    <section className="panel" aria-labelledby="create-lesson-title">
      <div className="panel-header">
        <div>
          <p className="page-eyebrow" style={{ marginBottom: 8 }}>
            Nueva lección
          </p>
          <h2 className="panel-title" id="create-lesson-title">
            Agregar lección al curso
          </h2>
          <p className="panel-sub">
            Define el orden, el tipo de contenido y el recurso. Las lecciones se
            envían en secuencia según su orden.
          </p>
        </div>
      </div>

      <div className="panel-body">
        <form ref={formRef} action={formAction} className="lesson-form">
          <input type="hidden" name="courseId" value={courseId} />

          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="lesson-order">
                Orden en la secuencia <span aria-hidden="true">*</span>
              </label>
              <input
                id="lesson-order"
                name="order_index"
                type="number"
                className="input"
                min={1}
                step={1}
                required
                defaultValue={suggestedOrderIndex}
                inputMode="numeric"
              />
              <p className="field-help">
                Posición única dentro del curso (1 = primera lección).
              </p>
            </div>

            <div className="field">
              <label className="label" htmlFor="lesson-type">
                Tipo de contenido <span aria-hidden="true">*</span>
              </label>
              <select
                id="lesson-type"
                name="content_type"
                className="select"
                required
                value={contentType}
                onChange={(e) => setContentType(e.target.value as ContentType)}
              >
                {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[]).map(
                  (value) => (
                    <option key={value} value={value}>
                      {CONTENT_TYPE_LABELS[value]}
                    </option>
                  ),
                )}
              </select>
              <p className="field-help">Formato de la lección que recibirá el alumno.</p>
            </div>

            <div className="field full">
              <label className="label" htmlFor="lesson-title">
                Título <span aria-hidden="true">*</span>
              </label>
              <input
                id="lesson-title"
                name="title"
                type="text"
                className="input"
                placeholder="Ej. Día 1: La creación"
                required
                maxLength={160}
                autoComplete="off"
              />
            </div>

            {contentType !== "link" && (
              <div className="field">
                <label className="label" htmlFor="lesson-resource-file">
                  Archivo desde tu equipo
                </label>
                <input
                  id="lesson-resource-file"
                  name="resource_file"
                  type="file"
                  className="input"
                  accept={fileAccept}
                />
                <p className="field-help">
                  Selecciona un audio o video local. Se guardará en el servidor y se usará como recurso de la lección.
                </p>
              </div>
            )}

            <div className="field">
              <label className="label" htmlFor="lesson-resource-url">
                {resourceLabel}
              </label>
              <input
                id="lesson-resource-url"
                name={resourceName}
                type="url"
                className="input"
                placeholder={resourcePlaceholder}
                inputMode="url"
                autoComplete="off"
              />
              <p className="field-help">{resourceHelp}</p>
            </div>

            <div className="field">
              <label className="label" htmlFor="lesson-secondary-url">
                {contentType === "link"
                  ? "URL de media (opcional)"
                  : "URL externa (opcional)"}
              </label>
              <input
                id="lesson-secondary-url"
                name={contentType === "link" ? "media_url" : "external_url"}
                type="url"
                className="input"
                placeholder="https://..."
                inputMode="url"
                autoComplete="off"
              />
              <p className="field-help">
                Campo alternativo si necesitas guardar una URL adicional.
              </p>
            </div>

            <div className="field full">
              <label className="label" htmlFor="lesson-caption">
                Texto acompañante <span className="label-hint">(opcional)</span>
              </label>
              <textarea
                id="lesson-caption"
                name="caption"
                className="textarea"
                placeholder="Mensaje o reflexión que acompañará la lección..."
                maxLength={1000}
                rows={3}
              />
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
