"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import TimePicker from "react-time-picker";
import "react-time-picker/dist/TimePicker.css";
import "react-clock/dist/Clock.css";
import {
  deleteCourseAction,
  setCoursePublishedAction,
  updateCourseAction,
  type CourseFormState,
  type DeleteCourseState,
} from "./actions";
import { playUiSound } from "../sound-ui";

const initialCourseFormState: CourseFormState = {
  status: "idle",
  message: "",
};

const initialDeleteCourseState: DeleteCourseState = {
  status: "idle",
  message: "",
};

export type CourseCardData = {
  id: string;
  title: string;
  description: string;
  send_time_local: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
};

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
      {pending ? "Guardando..." : "Guardar cambios"}
    </button>
  );
}

function DeleteCourseButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-danger btn-sm"
      disabled={pending}
      aria-label="Eliminar curso"
    >
      {pending ? "Eliminando..." : "Eliminar curso"}
    </button>
  );
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function CourseCard({ course }: { course: CourseCardData }) {
  const [editing, setEditing] = useState(false);
  const [editTime, setEditTime] = useState<string | null>(course.send_time_local);
  const [editSession, setEditSession] = useState(0);
  const [publishPending, startPublishTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [state, formAction] = useActionState<CourseFormState, FormData>(
    async (prev, formData) => {
      const result = await updateCourseAction(prev, formData);
      if (result.status === "success") {
        playUiSound("success");
        setFeedback({ ok: true, text: result.message });
        setEditing(false);
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialCourseFormState,
  );

  const [, deleteAction] = useActionState<DeleteCourseState, FormData>(
    async (prev, formData) => {
      if (
        !window.confirm(
          `¿Eliminar el curso "${course.title}"? Esta acción es irreversible y también eliminará sus lecciones, inscripciones y entregas asociadas.`,
        )
      ) {
        return prev;
      }
      const result = await deleteCourseAction(prev, formData);
      if (result.status === "success") {
        playUiSound("success");
        // La lista se refresca por revalidatePath; este card se desmonta.
      } else {
        playUiSound("error");
        setFeedback({ ok: false, text: result.message });
      }
      return result;
    },
    initialDeleteCourseState,
  );

  const handleTogglePublish = () => {
    setFeedback(null);
    startPublishTransition(async () => {
      const result = await setCoursePublishedAction(
        course.id,
        !course.is_published,
      );
      setFeedback({ ok: result.ok, text: result.message });
      playUiSound(result.ok ? "success" : "error");
    });
  };

  return (
    <article className="course-card" aria-labelledby={`course-title-${course.id}`}>
      <div className="course-card-top">
        <div className="course-card-main">
          <div className="course-title-row">
            <h3 className="course-title" id={`course-title-${course.id}`}>
              {course.title}
            </h3>
            <span
              className={`badge ${course.is_published ? "badge-published" : "badge-draft"}`}
            >
              <span className="badge-dot" aria-hidden="true" />
              {course.is_published ? "Publicado" : "Borrador"}
            </span>
          </div>

          {course.description ? (
            <p className="course-desc">{course.description}</p>
          ) : (
            <p className="course-desc empty">Sin descripción.</p>
          )}

          <div className="course-meta">
            <span className="meta-item">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M12 8v4l2.5 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>
                Hora de envío: <strong>{course.send_time_local}</strong>
              </span>
            </span>
            <span className="meta-item">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M7 4v3M17 4v3M4.5 9.5h15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <rect x="4" y="6" width="16" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <span>
                Actualizado: <strong>{formatDate(course.updated_at)}</strong>
              </span>
            </span>
          </div>
        </div>

        <div className="course-actions">
          <Link
            className="btn btn-secondary btn-sm"
            href={`/courses/${course.id}/lessons`}
            onClick={() => playUiSound("tap")}
          >
            Lecciones
          </Link>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const next = !editing;
              setEditing(next);
              setFeedback(null);
              if (next) {
                setEditTime(course.send_time_local);
                setEditSession((n) => n + 1);
              }
            }}
            aria-expanded={editing}
            aria-controls={`edit-course-${course.id}`}
          >
            {editing ? "Cerrar edición" : "Editar"}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${course.is_published ? "btn-ghost" : "btn-primary"}`}
            onClick={handleTogglePublish}
            disabled={publishPending}
            aria-pressed={course.is_published}
            aria-label={
              course.is_published
                ? `Despublicar curso ${course.title}`
                : `Publicar curso ${course.title}`
            }
          >
            {publishPending
              ? "Guardando..."
              : course.is_published
                ? "Despublicar"
                : "Publicar"}
          </button>

          <form action={deleteAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <DeleteCourseButton />
          </form>
        </div>
      </div>

      {feedback && !editing && (
        <div
          className={`notice ${feedback.ok ? "notice-success" : "notice-error"}`}
          role={feedback.ok ? "status" : "alert"}
          aria-live="polite"
        >
          <span aria-hidden="true">{feedback.ok ? "✓" : "!"}</span>
          <span>{feedback.text}</span>
        </div>
      )}

      {editing && (
        <div className="edit-panel" id={`edit-course-${course.id}`}>
          <div className="edit-panel-header">
            <h4 className="edit-panel-title">Editar curso</h4>
          </div>

          <form key={`${course.id}-${editSession}`} action={formAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor={`title-${course.id}`}>
                  Título <span aria-hidden="true">*</span>
                </label>
                <input
                  id={`title-${course.id}`}
                  name="title"
                  type="text"
                  className="input"
                  defaultValue={course.title}
                  required
                  maxLength={120}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor={`time-${course.id}`}>
                  Hora de envío local <span aria-hidden="true">*</span>
                </label>
                <div className="time-picker-wrap">
                  <TimePicker
                    id={`time-${course.id}`}
                    name="send_time_local"
                    value={editTime}
                    onChange={(value) => setEditTime((value as string | null) ?? course.send_time_local)}
                    format="HH:mm"
                    disableClock
                    clearIcon={null}
                    clockIcon={null}
                    className="time-picker"
                  />
                </div>
                <div className="time-presets" aria-label="Horas sugeridas">
                  {["06:00","07:00","08:00","09:00","12:00","18:00","20:00"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`time-preset-btn ${editTime === t ? "active" : ""}`}
                      onClick={() => { setEditTime(t); playUiSound("tap"); }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field full">
                <label className="label" htmlFor={`desc-${course.id}`}>
                  Descripción <span className="label-hint">(opcional)</span>
                </label>
                <textarea
                  id={`desc-${course.id}`}
                  name="description"
                  className="textarea"
                  defaultValue={course.description}
                  maxLength={500}
                  rows={3}
                />
              </div>
            </div>

            {state.status === "error" && (
              <div className="notice notice-error" role="alert" aria-live="polite">
                <span aria-hidden="true">!</span>
                <span>{state.message}</span>
              </div>
            )}

            <div className="form-actions">
              <SaveButton />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditing(false)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
