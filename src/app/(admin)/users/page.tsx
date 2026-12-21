import { Suspense } from "react";
import { getContainer } from "@/infrastructure/container";
import { UserRegisterForm } from "./user-register-form";
import {
  EnrollUserForm,
  type EnrollCourseOption,
  type EnrollUserOption,
} from "./enroll-user-form";

export const metadata = {
  title: "Usuarios | Holy Course Bible",
  description: "Registra usuarios e inscríbelos en cursos de WhatsApp.",
};

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function formatDateTime(value: Date | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function enrollmentStatusLabel(status: string): string {
  return status === "COMPLETED" ? "Completada" : "Activa";
}

type UserRow = {
  id: string;
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in: boolean;
  is_active: boolean;
  created_at: string;
};

async function UsersPanel() {
  const { listUsers, listCourses, listEnrollments } = getContainer().useCases;
  const [users, courses, enrollments] = await Promise.all([
    listUsers.execute({}),
    listCourses.execute({}),
    listEnrollments.execute({}),
  ]);

  const orderedUsers = [...users].sort(
    (a, b) => b.created_at.getTime() - a.created_at.getTime(),
  );

  const rows: UserRow[] = orderedUsers.map((user) => ({
    id: user.id,
    name: user.name,
    whatsapp_phone: user.whatsapp_phone,
    timezone: user.timezone,
    opted_in: user.opted_in,
    is_active: user.is_active,
    created_at: formatDate(user.created_at),
  }));

  const userOptions: EnrollUserOption[] = orderedUsers.map((user) => ({
    id: user.id,
    name: user.name,
    whatsapp_phone: user.whatsapp_phone,
    is_active: user.is_active,
  }));

  const courseOptions: EnrollCourseOption[] = [...courses]
    .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
    .map((course) => ({
      id: course.id,
      title: course.title,
      is_published: course.is_published,
    }));

  const courseById = new Map(courses.map((course) => [course.id, course]));
  const enrollmentsByUserId = new Map<string, typeof enrollments>();
  for (const enrollment of enrollments) {
    const list = enrollmentsByUserId.get(enrollment.user_id) ?? [];
    list.push(enrollment);
    enrollmentsByUserId.set(enrollment.user_id, list);
  }

  const activeCount = rows.filter((u) => u.is_active).length;
  const optedInCount = rows.filter((u) => u.opted_in).length;

  return (
    <>
      <EnrollUserForm users={userOptions} courses={courseOptions} />

      <section className="courses-section" aria-labelledby="users-list-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="users-list-title">
              Usuarios registrados
            </h2>
            <p className="section-meta">
              Contactos disponibles para inscribir en cursos. La inscripción
              inicia en la lección 1.
            </p>
          </div>
          <div className="stats-row" aria-label="Resumen de usuarios">
            <span className="stat-pill">
              <span className="stat-dot" aria-hidden="true" />
              <strong>{activeCount}</strong> activos
            </span>
            <span className="stat-pill">
              <span className="stat-dot gold" aria-hidden="true" />
              <strong>{optedInCount}</strong> con opt-in
            </span>
            <span className="stat-pill">
              <strong>{rows.length}</strong> total
            </span>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ☺
            </div>
            <h3 className="empty-title">Aún no hay usuarios</h3>
            <p className="empty-text">
              Registra el primer usuario con su número de WhatsApp y zona
              horaria para poder inscribirlo en un curso.
            </p>
          </div>
        ) : (
          <ul className="course-list">
            {rows.map((user) => (
              <li key={user.id}>
                <article
                  className="course-card"
                  aria-label={`Usuario ${user.name}`}
                >
                  <div className="course-card-top">
                    <div className="course-card-main">
                      <div className="course-title-row">
                        <h3 className="course-title">{user.name}</h3>
                        <span
                          className={`badge ${user.is_active ? "badge-published" : "badge-draft"}`}
                        >
                          <span className="badge-dot" aria-hidden="true" />
                          {user.is_active ? "Activo" : "Inactivo"}
                        </span>
                        <span
                          className={`badge ${user.opted_in ? "badge-published" : "badge-draft"}`}
                        >
                          <span className="badge-dot" aria-hidden="true" />
                          {user.opted_in ? "Opt-in" : "Sin opt-in"}
                        </span>
                      </div>

                      <div className="course-meta" style={{ marginTop: 10 }}>
                        <span className="meta-item">
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M7 4h10a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H9l-4.2 2.8c-.5.33-1.16-.03-1.16-.63V6a2 2 0 0 1 2-2Z"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>
                            WhatsApp: <strong>{user.whatsapp_phone}</strong>
                          </span>
                        </span>
                        <span className="meta-item">
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <circle
                              cx="12"
                              cy="12"
                              r="7.5"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                            <path
                              d="M12 7v5l3 2"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span>
                            Zona horaria: <strong>{user.timezone}</strong>
                          </span>
                        </span>
                        <span className="meta-item">
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M7 4v3M17 4v3M4.5 9.5h15"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                            <rect
                              x="4"
                              y="6"
                              width="16"
                              height="14"
                              rx="2.5"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                          </svg>
                          <span>
                            Registrado: <strong>{user.created_at}</strong>
                          </span>
                        </span>
                      </div>

                      <div style={{ marginTop: 14 }}>
                        <p className="label" style={{ marginBottom: 8 }}>
                          Inscripciones
                        </p>
                        {(enrollmentsByUserId.get(user.id) ?? []).length === 0 ? (
                          <p className="field-help" style={{ margin: 0 }}>
                            Sin inscripciones.
                          </p>
                        ) : (
                          <ul className="course-list" style={{ gap: 8 }}>
                            {(enrollmentsByUserId.get(user.id) ?? []).map((enrollment) => {
                              const course = courseById.get(enrollment.course_id);
                              return (
                                <li key={enrollment.id}>
                                  <div className="notice" style={{ margin: 0 }}>
                                    <div className="course-title-row" style={{ marginBottom: 6 }}>
                                      <strong className="lesson-course-name">
                                        {course ? course.title : "Curso no disponible"}
                                      </strong>
                                      <span
                                        className={`badge ${enrollment.status === "ACTIVE" ? "badge-published" : "badge-draft"}`}
                                      >
                                        <span className="badge-dot" aria-hidden="true" />
                                        {enrollmentStatusLabel(enrollment.status)}
                                      </span>
                                    </div>
                                    <div className="course-meta">
                                      <span className="meta-item">
                                        <span>
                                          Lección actual: <strong>#{enrollment.current_order_index}</strong>
                                        </span>
                                      </span>
                                      <span className="meta-item">
                                        <span>
                                          Último envío: <strong>{formatDateTime(enrollment.last_sent_at)}</strong>
                                        </span>
                                      </span>
                                      <span className="meta-item">
                                        <span>
                                          ID: <code className="delivery-code">{enrollment.id}</code>
                                        </span>
                                      </span>
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function UsersLoading() {
  return (
    <section className="courses-section" aria-label="Cargando usuarios">
      <div className="section-head">
        <div>
          <h2 className="section-title">Usuarios registrados</h2>
          <p className="section-meta">Cargando información...</p>
        </div>
      </div>
      <div className="course-list" aria-hidden="true">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    </section>
  );
}

export default function UsersPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Gestión de alumnos</p>
          <h1 className="page-title">Usuarios</h1>
          <p className="page-lead">
            Registra personas con su WhatsApp y zona horaria, e inscríbelas en
            un curso. Cada inscripción nueva comienza en la lección 1 en estado
            activo.
          </p>
        </div>
      </div>

      <UserRegisterForm />

      <Suspense fallback={<UsersLoading />}>
        <UsersPanel />
      </Suspense>
    </div>
  );
}
