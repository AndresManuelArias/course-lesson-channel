import { Suspense } from "react";
import Link from "next/link";
import { getContainer } from "@/infrastructure/container";
import { MarkReadButton } from "./mark-read-button";
import { MarkReadByReplyButton } from "./mark-read-by-reply-button";
import { SendAndCompleteButton } from "./send-and-complete-button";
import { CatchUpButton } from "./catch-up-button";

export const metadata = {
  title: "Entregas | Holy Course Bible",
  description: "Seguimiento de entregas, lecturas y estado de inscripciones.",
};

type SearchParams = Promise<{
  userId?: string | string[];
  enrollmentId?: string | string[];
}>;

function isReadSimulatorEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_ENABLE_READ_SIMULATOR === "true" ||
    process.env.NODE_ENV !== "production"
  );
}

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

function readSourceLabel(source: string | null | undefined): string {
  switch (source) {
    case "RECEIPT":
      return "Recibo de lectura";
    case "USER_REPLY":
      return "Respuesta del usuario";
    case "SIMULATOR":
      return "Simulador/manual";
    case "ADMIN_MANUAL":
      return "Manual (admin)";
    case "SEND_AND_COMPLETE":
      return "Envío y completar";
    case null:
    case undefined:
    case "":
      return "—";
    default:
      return source;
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
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const userId = pickOne(params.userId).trim();
  const enrollmentId = pickOne(params.enrollmentId).trim();

  const {
    listUsers,
    listCourses,
    listLessonsByCourse,
    listDeliveries,
    listEnrollments,
  } = getContainer().useCases;
  const simulatorEnabled = isReadSimulatorEnabled();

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
  let userEnrollments: Awaited<ReturnType<typeof listEnrollments.execute>> = [];
  let loadError = "";

  if (hasFilter) {
    try {
      [items, userEnrollments] = await Promise.all([
        listDeliveries.execute({
          userId: userId || undefined,
          enrollmentId: enrollmentId || undefined,
        }),
        userId
          ? listEnrollments.execute({ userId })
          : Promise.resolve([]),
      ]);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (/^User not found/i.test(msg)) {
        loadError = "No se encontró el usuario seleccionado.";
      } else if (/^Enrollment not found/i.test(msg)) {
        loadError = "No se encontró la inscripción indicada.";
      } else {
        loadError = "No se pudieron cargar las entregas. Intenta de nuevo.";
      }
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

      {userId && !loadError ? (
        <section className="panel" aria-labelledby="enrollments-state-title">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" id="enrollments-state-title">
                Estado de inscripciones
              </h2>
              <p className="panel-sub">
                Seguimiento por usuario: lección actual y último envío.
              </p>
            </div>
          </div>
          <div className="panel-body">
            {userEnrollments.length === 0 ? (
              <p className="field-help" style={{ margin: 0 }}>
                Este usuario no tiene inscripciones.
              </p>
            ) : (
              <ul className="course-list" style={{ gap: 10 }}>
                {userEnrollments.map((enrollment) => {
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
                              Inscripción: <code className="delivery-code">{enrollment.id}</code>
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
        </section>
      ) : null}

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
              const isSentOrDelivered =
                delivery.status === "SENT" || delivery.status === "DELIVERED";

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
                        {isSentOrDelivered && simulatorEnabled ? (
                          <MarkReadButton deliveryId={delivery.id} viewed={viewed} />
                        ) : viewed ? (
                          <p className="delivery-read-note" aria-label="Lectura registrada">
                            <span className="delivery-read-check" aria-hidden="true">
                              ✓
                            </span>
                            Lectura registrada
                          </p>
                        ) : isSentOrDelivered && !viewed ? (
                          <p className="delivery-read-note delivery-read-note-muted" aria-label="Lectura pendiente">
                            <span className="delivery-gate-dot" aria-hidden="true" />
                            Pendiente de lectura (solo lectura)
                          </p>
                        ) : null}
                        {!viewed && isSentOrDelivered ? (
                          <MarkReadByReplyButton deliveryId={delivery.id} viewed={viewed} />
                        ) : null}
                        {!viewed && item.enrollment_status === "ACTIVE" ? (
                          <SendAndCompleteButton deliveryId={delivery.id} />
                        ) : null}
                        {!viewed && isSentOrDelivered ? (
                          <p className="delivery-gate-note">
                            <span className="delivery-gate-dot" aria-hidden="true" />
                            Bloquea avance hasta leerse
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
                        <dt>Fuente de lectura</dt>
                        <dd>{readSourceLabel(delivery.read_source)}</dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Inscripción</dt>
                        <dd>
                          <code className="delivery-code">{delivery.enrollment_id}</code>
                        </dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Lección actual (inscripción)</dt>
                        <dd>#{item.current_order_index}</dd>
                      </div>
                      <div className="delivery-meta-item">
                        <dt>Último envío (inscripción)</dt>
                        <dd>{formatDateTime(item.last_sent_at)}</dd>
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

export default function DeliveriesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const simulatorEnabled = isReadSimulatorEnabled();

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

      <section className="simulator-card" aria-labelledby="simulator-title">
        <div className="simulator-card-head">
          <div>
            <div className="simulator-badge-row">
              <span className={`simulator-badge ${simulatorEnabled ? "" : "simulator-badge-muted"}`.trim()}>
                <span className="simulator-badge-dot" aria-hidden="true" />
                {simulatorEnabled ? "Simulador local · dev" : "Simulador deshabilitado"}
              </span>
            </div>
            <h2 className="simulator-title" id="simulator-title">
              Probar bloqueo, avance y cierre (HU-10)
            </h2>
            <p className="simulator-lead">
              Valida la regla de lectura: una entrega no leída bloquea el avance;
              al marcarla como leída, el siguiente cron puede avanzar (o cerrar el
              curso si era la última).
            </p>
          </div>
          <Link className="btn btn-ghost simulator-docs-link" href="/api-docs">
            Ver API docs
          </Link>
        </div>

        <div style={{ marginBottom: 12 }}>
          <CatchUpButton />
          <p className="simulator-step-text" style={{ marginTop: 8 }}>
            Envía lecciones pendientes cuando ya pasó la hora configurada (catch-up).
          </p>
        </div>
        {simulatorEnabled ? (
          <>
            <ol className="simulator-steps">
              <li className="simulator-step">
                <span className="simulator-step-num" aria-hidden="true">
                  1
                </span>
                <div>
                  <p className="simulator-step-title">Envía la lección pendiente</p>
                  <p className="simulator-step-text">
                    Ejecuta el cron de entregas{" "}
                    <code className="delivery-code">GET /api/cron/daily-lessons</code>{" "}
                    (o POST).
                  </p>
                </div>
              </li>
              <li className="simulator-step">
                <span className="simulator-step-num" aria-hidden="true">
                  2
                </span>
                <div>
                  <p className="simulator-step-title">Marca la entrega como leída</p>
                  <p className="simulator-step-text">
                    En la fila correspondiente pulsa{" "}
                    <strong>“Simular lectura (dev)”</strong>. Simula la confirmación
                    de lectura de WhatsApp.
                  </p>
                </div>
              </li>
              <li className="simulator-step">
                <span className="simulator-step-num" aria-hidden="true">
                  3
                </span>
                <div>
                  <p className="simulator-step-title">Vuelve a ejecutar el cron</p>
                  <p className="simulator-step-text">
                    Si estaba leída, avanza a la siguiente lección. Si era la última,
                    la inscripción queda <strong>COMPLETADA</strong>.
                  </p>
                </div>
              </li>
            </ol>

            <p className="simulator-footnote">
              Endpoint directo:{" "}
              <code className="delivery-code">POST /api/simulator/read</code>{" "}
              <span className="simulator-footnote-sep" aria-hidden="true">
                ·
              </span>{" "}
              <Link className="inline-link" href="/api-docs">
                Documentación de API
              </Link>
            </p>
          </>
        ) : (
          <div className="notice simulator-readonly-note" role="status">
            <span aria-hidden="true">◎</span>
            <span>
              Modo solo lectura: la simulación de lectura está deshabilitada en este
              entorno. Para habilitarla en desarrollo/local, define{" "}
              <code className="delivery-code">NEXT_PUBLIC_ENABLE_READ_SIMULATOR=true</code>.
              En producción se recomienda mantenerla deshabilitada.
            </span>
          </div>
        )}
      </section>

      <Suspense fallback={<DeliveriesLoading />}>
        <DeliveriesPanel searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
