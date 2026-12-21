import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getContainer } from "@/infrastructure/container";
import { LessonCreateForm } from "./lesson-create-form";

type PageProps = {
  params: Promise<{ courseId: string }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { courseId } = await params;
  const courses = await getContainer().useCases.listCourses.execute({});
  const course = courses.find((c) => c.id === courseId);
  return {
    title: course
      ? `Lecciones · ${course.title} | Holy Course Bible`
      : "Lecciones | Holy Course Bible",
    description: "Gestiona la secuencia de lecciones diarias del curso.",
  };
}

const CONTENT_TYPE_LABELS: Record<string, string> = {
  audio: "Audio",
  video: "Video",
  link: "Enlace",
};

const CONTENT_TYPE_ICONS: Record<string, string> = {
  audio: "♫",
  video: "▶",
  link: "↗",
};

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function resourceForLesson(lesson: {
  content_type: string;
  media_url: string | null;
  external_url: string | null;
}): { label: string; url: string } | null {
  const primary =
    lesson.content_type === "link" ? lesson.external_url : lesson.media_url;
  const secondary =
    lesson.content_type === "link" ? lesson.media_url : lesson.external_url;
  const url = primary || secondary;
  if (!url) return null;
  return {
    label: lesson.content_type === "link" ? "Abrir enlace" : "Ver recurso",
    url,
  };
}

async function LessonsPanel({ courseId }: { courseId: string }) {
  const container = getContainer();
  const [courses, lessons] = await Promise.all([
    container.useCases.listCourses.execute({}),
    container.useCases.listLessonsByCourse.execute({ courseId }).catch(() => null),
  ]);

  const course = courses.find((c) => c.id === courseId);
  if (!course || lessons === null) {
    notFound();
  }

  const suggestedOrderIndex =
    lessons.length > 0
      ? Math.max(...lessons.map((l) => l.order_index)) + 1
      : 1;

  return (
    <>
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Secuencia del curso</p>
          <h1 className="page-title">Lecciones</h1>
          <p className="page-lead">
            <span className="lesson-course-name">{course.title}</span>
            <span className="lesson-course-meta">
              {" "}
              · Envío {course.send_time_local} ·{" "}
              {course.is_published ? "Publicado" : "Borrador"}
            </span>
          </p>
        </div>
        <div className="page-header-actions">
          <Link href="/courses" className="btn btn-secondary">
            ← Volver a cursos
          </Link>
        </div>
      </div>

      <LessonCreateForm
        courseId={course.id}
        suggestedOrderIndex={suggestedOrderIndex}
      />

      <section className="courses-section" aria-labelledby="lessons-list-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="lessons-list-title">
              Secuencia de lecciones
            </h2>
            <p className="section-meta">
              Se muestran en el orden en que se enviarán por WhatsApp.
            </p>
          </div>
          <div className="stats-row" aria-label="Resumen de lecciones">
            <span className="stat-pill">
              <strong>{lessons.length}</strong>{" "}
              {lessons.length === 1 ? "lección" : "lecciones"}
            </span>
            {lessons.length > 0 && (
              <span className="stat-pill">
                <span className="stat-dot" aria-hidden="true" />
                Próximo orden sugerido: <strong>{suggestedOrderIndex}</strong>
              </span>
            )}
          </div>
        </div>

        {lessons.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ☰
            </div>
            <h3 className="empty-title">Este curso aún no tiene lecciones</h3>
            <p className="empty-text">
              Agrega la primera lección con orden 1. Después podrás seguir
              creando la secuencia diaria.
            </p>
          </div>
        ) : (
          <ol className="lesson-list">
            {lessons.map((lesson) => {
              const resource = resourceForLesson(lesson);
              const typeLabel =
                CONTENT_TYPE_LABELS[lesson.content_type] ?? lesson.content_type;
              const typeIcon = CONTENT_TYPE_ICONS[lesson.content_type] ?? "•";
              return (
                <li key={lesson.id} className="lesson-card">
                  <div className="lesson-order" aria-label={`Orden ${lesson.order_index}`}>
                    <span className="lesson-order-number">{lesson.order_index}</span>
                    <span className="lesson-order-label">orden</span>
                  </div>

                  <div className="lesson-main">
                    <div className="lesson-title-row">
                      <h3 className="lesson-title">{lesson.title}</h3>
                      <span className={`badge lesson-type-badge lesson-type-${lesson.content_type}`}>
                        <span aria-hidden="true">{typeIcon}</span>
                        {typeLabel}
                      </span>
                    </div>

                    {lesson.caption ? (
                      <p className="lesson-caption">{lesson.caption}</p>
                    ) : (
                      <p className="lesson-caption empty">Sin texto acompañante.</p>
                    )}

                    <div className="lesson-meta">
                      {resource ? (
                        <a
                          className="meta-item lesson-resource-link"
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M10 7H7a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h7a3 3 0 0 0 3-3v-3"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                            <path
                              d="M14 4h6m0 0v6m0-6-9 9"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span>{resource.label}</span>
                        </a>
                      ) : (
                        <span className="meta-item">
                          <span className="lesson-muted">Sin URL de recurso.</span>
                        </span>
                      )}
                      <span className="meta-item">
                        <span className="lesson-muted">
                          Creada: {formatDate(lesson.created_at)}
                        </span>
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}

function LessonsLoading() {
  return (
    <div aria-label="Cargando lecciones">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Secuencia del curso</p>
          <h1 className="page-title">Lecciones</h1>
          <p className="page-lead">Cargando información del curso...</p>
        </div>
      </div>
      <div className="course-list" aria-hidden="true">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    </div>
  );
}

export default async function CourseLessonsPage({ params }: PageProps) {
  const { courseId } = await params;

  return (
    <div>
      <Suspense fallback={<LessonsLoading />}>
        <LessonsPanel courseId={courseId} />
      </Suspense>
    </div>
  );
}
