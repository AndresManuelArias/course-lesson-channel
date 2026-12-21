import { Suspense } from "react";
import Link from "next/link";
import { getContainer } from "@/infrastructure/container";
import { MarkReadButton } from "./mark-read-button";

export const metadata = {
  title: "Entregas | Holy Course Bible",
  description: "Seguimiento de entregas, lecturas y estado de inscripciones.",
};

type SearchParams = Promise<{
  userId?: string | string[];
  enrollmentId?: string | string[];
}>;

function pickOne(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function formatDateTime(value: Date | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function deliveryStatusLabel(status: string): string {
  switch (status) {
    case "SENT":
      return "Enviada";
    case "DELIVERED":
      return "Entregada";
    case "PENDING":
      return "Pendiente";
    case "FAILED":
      return "Fallida";
    default:
      return status;
  }
}

function deliveryStatusTone(
  status: string,
): "success" | "warn" | "danger" | "muted" {
  switch (status) {
    case "SENT":
    case "DELIVERED":
      return "success";
    case "PENDING":
      return "warn";
    case "FAILED":
      return "danger";
    default:
      return "muted";
  }
}

function enrollmentStatusLabel(status: string): string {
  return status === "COMPLETED" ? "Completada" : "Activa";
}

function lessonTypeLabel(type: string): string {
  switch (type) {
    case "audio":
      return "Audio";
    case "video":
      return "Video";
    case "image":
      return "Imagen";
    case "document":
      return "Documento";
    case "link":
      return "Enlace";
    default:
      return type;
  }
}

async function DeliveriesPanel({
  userId,
  enrollmentId,
}: {
  userId: string;
  enrollmentId: string;
}) {
  const { listUsers, listCourses, listLessonsByCourse, listDeliveries } =
    getContainer().useCases;

  const [users, courses] = await Promise.all([
    listUsers.execute({}),
    listCourses.execute({}),
  ]);

  const orderedUsers = [...users].sort((a, b) => a.name.localeCompare(b.name));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const userById = new Map(users.map((u) => [u.id, u]));

  const selectedUser = userId ? userById.get(userId) ?? null : null;
  const hasFilter = Boolean(userId || enrollmentId);

  let items: Awaited<ReturnType<typeof listDeliveries.execute>> = [];
  let loadError = "";

  if (hasFilter) {
    try {
      items = await listDeliveries.execute({
        userId: userId || undefined,
        enrollmentId: enrollmentId || undefined,
      });
    } catch (error) {
      loadError =
        error instanceof Error && error.message.trim()
          ? error.message
          : "No se pudieron cargar las entregas.";
    }
  }

  // Resolve lesson info for referenced courses (presentation-only composition).
  const courseIds = [...new Set(items.map((i) => i.course_id))];
  const lessonsByCourse = new Map<
    string,
    Awaited<ReturnType<typeof listLessonsByCourse.execute>>
  >();
  await Promise.all(
    courseIds.map(async (courseId) => {
      try {
        const lessons = await listLessonsByCourse.execute({ courseId });
        lessonsByCourse.set(courseId, lessons);
      } catch {
        // Course may have been removed; keep UI resilient.
        lessonsByCourse.set(courseId, []);
      }
    }),
  );

  const lessonById = new Map(
    [...lessonsByCourse.values()]
      .flat()
      .map((lesson) => [lesson.id, lesson]),
  );

  // Newest first for follow-up.
  const ordered = [...items].sort((a, b) => {
    const da = a.delivery.sent_at?.getTime() ?? a.delivery.created_at.getTime();
    const db = b.delivery.sent_at?.getTime() ?? b.delivery.created_at.getTime();
    return db - da;
  });

  const readCount = ordered.filter((i) => i.delivery.viewed_at).length;
  const pendingReadCount = ordered.filter(
    (i) => !i.delivery.viewed_at && i.delivery.status !== "FAILED",
  ).length;
  const failedCount = ordered.filter((i) => i.delivery.status === "FAILED").length;

  return (
    <>
      <section className="panel" aria-labelledby="delivery-filter-title">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" id="delivery-filter-title">
              Filtrar seguimiento
            </h2>
            <p className="panel-sub">
              Selecciona un usuario para ver su historial de entregas por
              inscripción y curso. También puedes filtrar por ID de inscripción.
            </p>
          </div>
        </div>
        <div className="panel-body">
          <form className="form-grid delivery-filter-form" method="get" action="/deliveries">
            <div className="field">
              <label className="label" htmlFor="userId">
                Usuario
              </label>
              <select
                id="userId"
                name="userId"
                className="select"
                defaultValue={userId}
              >
                <option value="">Selecciona un usuario…</option>
                {orderedUsers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.whatsapp_phone})
                  </option>
                ))}
              </select>
              <p className="field-help">
                Muestra todas las entregas de las inscripciones del usuario.
              </p>
            </div>

            <div className="field">
              <label className="label" htmlFor="enrollmentId">
                ID de inscripción <span className="label-hint">(opcional)</span>
              </label>
              <input
                id="enrollmentId"
                name="enrollmentId"
                className="input"
                type="text"
                defaultValue={enrollmentId}
                placeholder="enr_..."
                autoComplete="off"
                spellCheck={false}
              />
              <p className="field-help">
                Útil para diagnóstico puntual. Si se indica, se usa este filtro.
              </p>
            </div>

            <div className="form-actions delivery-filter-actions">
              <button type="submit" className="btn btn-primary">
                Ver entregas
              </button>
              {hasFilter ? (
                <Link className="btn btn-ghost" href="/deliveries">
                  Limpiar filtro
                </Link>
              ) : null}
            </div>
          </form>
        </div>
      </section>

      <section className="courses-section" aria-labelledby="deliveries-list-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="deliveries-list-title">
              Historial de entregas
            </h2>
            <p className="section-meta">
              {selectedUser ? (
                <>
                  Mostrando entregas de{" "}
                  <strong className="lesson-course-name">{selectedUser.name}</strong>{" "}
                  <span className="lesson-course-meta">
                    ({selectedUser.whatsapp_phone})
                  </span>
                  .
                </>
              ) : enrollmentId ? (
                <>
                  Mostrando entregas de la inscripción{" "}
                  <strong className="lesson-course-name">{enrollmentId}</strong>.
                </>
              ) : (
                "Elige un filtro para consultar el estado de envío y lectura."
              )}
            </p>
          </div>

          {hasFilter && !loadError ? (
            <div className="stats-row" aria-label="Resumen de entregas">
              <span className="stat-pill">
                <strong>{ordered.length}</strong> total
              </span>
              <span className="stat-pill">
                <span className="stat-dot" aria-hidden="true" />
                <strong>{readCount}</strong> leídas
              </span>
              <span className="stat-pill">
                <span className="stat-dot gold" aria-hidden="true" />
                <strong>{pendingReadCount}</strong> pendientes de lectura
              </span>
              <span className="stat-pill">
                <span className="stat-dot danger" aria-hidden="true" />
                <strong>{failedCount}</strong> fallidas
              </span>
            </div>
          ) : null}
        </div>

        {!hasFilter ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ◷
            </div>
            <h3 className="empty-title">Selecciona un usuario</h3>
            <p className="empty-text">
              Para dar seguimiento (HU-04), elige un usuario y consulta qué
              lección se envió, cuándo se envió, si fue leída y el estado de la
              inscripción.
            </p>
          </div>
        ) : loadError ? (
          <div className="notice notice-error" role="alert">
            <p style={{ margin: 0 }}>{loadError}</p>
          </div>
        ) : ordered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ✉
            </div>
            <h3 className="empty-title">Sin entregas registradas</h3>
            <p className="empty-text">
              Este filtro no tiene entregas todavía. Cuando el cron/envío
              procese una lección, aparecerá aquí con su fecha y estado.
            </p>
          </div>
        ) : (
          <ul className="course-list delivery-list">
            {ordered.map((item) => {
              const { delivery } = item;
              const lesson = lessonById.get(delivery.lesson_id);
              const course = courseById.get(item.course_id);
              const user = userById.get(delivery.user_id);
              const viewed = Boolean(delivery.viewed_at);
              const statusTone = deliveryStatusTone(delivery.status);
              const canMarkRead =
                !viewed &&
                (delivery.status === "SENT" || delivery.status === "DELIVERED");

              return (
                <li key={delivery.id}>
                  <article
                    className="course-card delivery-card"
                    aria-label={`Entrega de ${lesson ? `lección ${lesson.order_index}` : "lección"}`}
                  >
                    <div className="delivery-card-top">
                      <div className="delivery-main">
                        <div className="course-title-row">
                          <span className="lesson-order delivery-order" aria-hidden="true">
                            <span className="lesson-order-number">
                              {lesson ? lesson.order_index : "?"}
                            </span>
                            <span className="lesson-order-label">Día</span>
                          </span>
                          <div className="delivery-title-wrap">
                            <p className="delivery-kicker">
                              {course ? course.title : "Curso no disponible"}
                            </p>
                            <h3 className="course-title delivery-title">
                              {lesson ? lesson.title : "Lección no disponible"}
                            </h3>
                          </div>
                        </div>

                        <div className="delivery-badges" aria-label="Estados">
                          <span className={`badge delivery-badge delivery-badge-${statusTone}`}>
                            <span className="badge-dot" aria-hidden="true" />
                            {deliveryStatusLabel(delivery.status)}
                          </span>
                          <span
                            className={`badge ${viewed ? "badge-published" : "badge-draft"}`}
                          >
                            <span className="badge-dot" aria-hidden="true" />
                            {viewed ? "Leída" : "Sin lectura"}
                          </span>
                          <span
                            className={`badge ${item.enrollment_status === "ACTIVE" ? "badge-published" : "badge-draft"}`}
                          >
                            <span className="badge-dot" aria-hidden="true" />
                            Inscripción {enrollmentStatusLabel(item.enrollment_status)}
                          </span>
                          {lesson ? (
                            <span className="badge lesson-type-badge lesson-type-link">
                              {lessonTypeLabel(lesson.content_type)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="delivery-side">
                        {canMarkRead ? <MarkReadButton deliveryId={delivery.id} /> : null}
                        {viewed ? (
                          <p className="delivery-read-note" aria-label="Lectura registrada">
                            <span className="delivery-read-check" aria-hidden="true">✓</span>
                            Lectura registrada
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <dl className="delivery-meta-grid">
                      <div className="delivery-meta-item">
                        <dt>Usuario</dt>
                        <dd>{user ? `${user.name} · ${user.whatsapp_phone}` : delivery.user_id}</dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Fecha programada</dt>
                        <dd>{delivery.scheduled_for_date}</dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Enviada (sent_at)</dt>
                        <dd>{formatDateTime(delivery.sent_at)}</dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Leída (viewed_at)</dt>
                        <dd>
                          {delivery.viewed_at ? (
                            <strong className="delivery-read-value">
                              {formatDateTime(delivery.viewed_at)}
                            </strong>
                          ) : (
                            <span className="delivery-pending-value">
                              Pendiente — bloquea avance
                            </span>
                          )}
                        </dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Inscripción</dt>
                        <dd>
                          <code className="delivery-code">{delivery.enrollment_id}</code>
                        </dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>ID proveedor</dt>
                        <dd>
                          {delivery.provider_message_id ? (
                            <code className="delivery-code">{delivery.provider_message_id}</code>
                          ) : (
                            "—"
                          )}
                        </dd>
                      </div>
                    </dl>

                    {delivery.error_message ? (
                      <p className="notice notice-error delivery-error" role="status">
                        <span>
                          <strong>Error de envío:</strong> {delivery.error_message}
                        </span>
                      </p>
                    ) : null}

                    <p className="delivery-footnote">
                      Registrada: {formatDate(delivery.created_at)}
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function DeliveriesLoading() {
  return (
    <section className="courses-section" aria-label="Cargando entregas">
      <div className="section-head">
        <div>
          <h2 className="section-title">Historial de entregas</h2>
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

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const userId = pickOne(params.userId).trim();
  const enrollmentId = pickOne(params.enrollmentId).trim();

  return (
    <div>
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Seguimiento operativo</p>
          <h1 className="page-title">Entregas</h1>
          <p className="page-lead">
            Consulta qué lección se envió a cada usuario, cuándo salió, si fue
            leída y el estado actual de la inscripción para diagnosticar
            bloqueos del avance diario.
          </p>
        </div>
      </div>

      <Suspense fallback={<DeliveriesLoading />}>
        <DeliveriesPanel userId={userId} enrollmentId={enrollmentId} />
      </Suspense>
    </div>
  );
}
