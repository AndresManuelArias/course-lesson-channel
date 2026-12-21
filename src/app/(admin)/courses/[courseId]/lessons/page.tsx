import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getContainer } from "@/infrastructure/container";
import { LessonCreateForm } from "./lesson-create-form";
import { LessonItem, type LessonItemData } from "./lesson-item";

type PageProps = {
  params: Promise<{ courseId: string }>;
};

export const metadata = {
  title: "Lecciones | Holy Course Bible",
  description: "Gestiona la secuencia de lecciones diarias del curso.",
};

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

  const items: LessonItemData[] = lessons.map((lesson) => ({
    id: lesson.id,
    course_id: lesson.course_id,
    order_index: lesson.order_index,
    title: lesson.title,
    content_type: lesson.content_type,
    media_url: lesson.media_url,
    external_url: lesson.external_url,
    caption: lesson.caption,
    created_at: lesson.created_at.toISOString(),
  }));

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

        {items.length === 0 ? (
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
            {items.map((lesson) => (
              <LessonItem key={lesson.id} lesson={lesson} courseId={course.id} />
            ))}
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

async function LessonsRoute({ params }: PageProps) {
  const { courseId } = await params;
  return <LessonsPanel courseId={courseId} />;
}

export default function CourseLessonsPage({ params }: PageProps) {
  return (
    <div>
      <Suspense fallback={<LessonsLoading />}>
        <LessonsRoute params={params} />
      </Suspense>
    </div>
  );
}
