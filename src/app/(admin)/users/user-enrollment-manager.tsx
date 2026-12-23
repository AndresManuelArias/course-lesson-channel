"use client";

import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import {
  enrollUserAction,
  unenrollUserAction,
  sendPendingLessonAction,
  type EnrollFormState,
  type UnenrollFormState,
  type SendPendingLessonState,
} from "./actions";
import { playUiSound } from "../sound-ui";

export type ManagedCourseOption = {
  id: string;
  title: string;
  is_published: boolean;
};

export type ManagedEnrollment = {
  id: string;
  course_id: string;
  course_title: string;
  course_missing: boolean;
  status: "ACTIVE" | "COMPLETED";
  current_order_index: number;
  last_sent_at_label: string;
  can_send_pending: boolean;
};

const enrollInitial: EnrollFormState = { status: "idle", message: "" };
const unenrollInitial: UnenrollFormState = { status: "idle", message: "" };
const sendInitial: SendPendingLessonState = { status: "idle", message: "" };

function AddSubmit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-primary btn-sm"
      disabled={disabled || pending}
    >
      {pending ? "Inscribiendo..." : "Inscribir"}
    </button>
  );
}

function RemoveSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="btn btn-danger btn-sm"
      disabled={pending}
      aria-label="Quitar inscripción"
      title="Quitar este curso del usuario"
    >
      {pending ? "Quitando..." : "Quitar"}
    </button>
  );
}

function SendPendingButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>
      {pending ? "Enviando..." : "Enviar lección pendiente"}
    </button>
  );
}

function SendPendingForm({ enrollmentId }: { enrollmentId: string }) {
  const [state, formAction] = useActionState<SendPendingLessonState, FormData>(
    async (prev, formData) => {
      const result = await sendPendingLessonAction(prev, formData);
      playUiSound(result.status === "success" ? "success" : "error");
      return result;
    },
    sendInitial,
  );

  return (
    <form action={formAction}>
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <SendPendingButton />
      {state.status !== "idle" && (
        <p className={`inline-feedback ${state.status === "error" ? "inline-error" : "inline-success"}`} role={state.status === "error" ? "alert" : "status"}>
          {state.message}
        </p>
      )}
    </form>
  );
}

function AddEnrollmentForm({
  userId,
  userName,
  courses,
}: {
  userId: string;
  userName: string;
  courses: ManagedCourseOption[];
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
    enrollInitial,
  );

  if (courses.length === 0) {
    return (
      <p className="field-help" style={{ margin: 0 }}>
        No hay cursos disponibles para inscribir.
      </p>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="user-enroll-inline">
      <input type="hidden" name="user_id" value={userId} />
      <div className="user-enroll-inline-row">
        <label className="visually-hidden" htmlFor={`add-course-${userId}`}>
          Agregar curso para {userName}
        </label>
        <select
          id={`add-course-${userId}`}
          name="course_id"
          className="select"
          defaultValue=""
          required
        >
          <option value="" disabled>
            Selecciona un curso para inscribir…
          </option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}
              {course.is_published ? "" : " (borrador)"}
            </option>
          ))}
        </select>
        <AddSubmit disabled={courses.length === 0} />
      </div>
      {state.status !== "idle" && (
        <p
          className={`inline-feedback ${state.status === "error" ? "inline-error" : "inline-success"}`}
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

function EnrollmentRow({
  enrollment,
  userId,
}: {
  enrollment: ManagedEnrollment;
  userId: string;
}) {
  const [state, formAction] = useActionState<UnenrollFormState, FormData>(
    async (prev, formData) => {
      const result = await unenrollUserAction(prev, formData);
      if (result.status === "success") {
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    unenrollInitial,
  );

  const statusLabel = enrollment.status === "COMPLETED" ? "Completada" : "Activa";

  return (
    <li className="user-enrollment-item">
      <div className="user-enrollment-row">
        <div className="user-enrollment-main">
          <div className="course-title-row" style={{ marginBottom: 4 }}>
            <span className="lesson-course-name">
              {enrollment.course_missing ? (
                <span className="text-muted">Curso no disponible</span>
              ) : (
                enrollment.course_title
              )}
            </span>
            <span
              className={`badge ${enrollment.status === "ACTIVE" ? "badge-published" : "badge-draft"}`}
            >
              <span className="badge-dot" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          <div className="user-enrollment-meta">
            <span>
              Lección actual: <strong>#{enrollment.current_order_index}</strong>
            </span>
            <span className="meta-sep" aria-hidden="true">
              ·
            </span>
            <span>
              Último envío: <strong>{enrollment.last_sent_at_label}</strong>
            </span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
          {enrollment.can_send_pending ? (
            <SendPendingForm enrollmentId={enrollment.id} />
          ) : null}
          <form
            action={formAction}
            className="inline-form"
            onSubmit={(e) => {
              if (
                !window.confirm(
                  `¿Quitar el curso "${enrollment.course_title}" de este usuario? Se eliminará su inscripción.`,
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="enrollment_id" value={enrollment.id} />
            <input type="hidden" name="user_id" value={userId} />
            <RemoveSubmit />
          </form>
        </div>
      </div>

      {state.status === "error" && (
        <p className="inline-error" role="alert" style={{ marginTop: 8 }}>
          {state.message}
        </p>
      )}
    </li>
  );
}

export function UserEnrollmentManager({
  userId,
  userName,
  enrollments,
  courses,
}: {
  userId: string;
  userName: string;
  enrollments: ManagedEnrollment[];
  courses: ManagedCourseOption[];
}) {
  const enrolledCourseIds = new Set(enrollments.map((e) => e.course_id));
  const availableCourses = courses.filter((c) => !enrolledCourseIds.has(c.id));

  return (
    <div className="user-enrollment-manager">
      <div className="user-enrollment-manager-head">
        <p className="label" style={{ margin: 0 }}>
          Cursos inscritos
        </p>
        <span className="field-help">
          {enrollments.length} {enrollments.length === 1 ? "curso" : "cursos"}
        </span>
      </div>

      {enrollments.length === 0 ? (
        <p className="field-help" style={{ margin: "0 0 10px" }}>
          Sin inscripciones. Asigna un curso para que empiece a recibir
          lecciones.
        </p>
      ) : (
        <ul className="user-enrollment-list">
          {enrollments.map((enrollment) => (
            <EnrollmentRow
              key={enrollment.id}
              enrollment={enrollment}
              userId={userId}
            />
          ))}
        </ul>
      )}

      <div className="user-enrollment-add">
        <p className="field-help user-enrollment-add-label">Agregar curso</p>
        {courses.length === 0 ? (
          <p className="field-help" style={{ margin: 0 }}>
            No hay cursos creados todavía. Crea un curso para poder inscribir usuarios.
          </p>
        ) : availableCourses.length === 0 ? (
          <p className="field-help" style={{ margin: 0 }}>
            Este usuario ya está inscrito en todos los cursos disponibles.
          </p>
        ) : (
          <AddEnrollmentForm
            userId={userId}
            userName={userName}
            courses={availableCourses}
          />
        )}
      </div>
    </div>
  );
}
