import { Suspense } from "react";
import { getContainer } from "@/infrastructure/container";
import { CourseCreateForm } from "./course-create-form";
import { CourseCard, type CourseCardData } from "./course-card";

export const metadata = {
  title: "Cursos | Holy Course Bible",
  description: "Crea, edita y publica cursos diarios para WhatsApp.",
};

function formatDate(value: Date): string {
  return value.toISOString();
}

async function CoursesPanel() {
  const courses = await getContainer().useCases.listCourses.execute({});

  // Presentation-only ordering: newest first for admin convenience.
  const ordered = [...courses].sort(
    (a, b) => b.created_at.getTime() - a.created_at.getTime(),
  );

  const items: CourseCardData[] = ordered.map((course) => ({
    id: course.id,
    title: course.title,
    description: course.description,
    send_time_local: course.send_time_local,
    is_published: course.is_published,
    created_at: formatDate(course.created_at),
    updated_at: formatDate(course.updated_at),
  }));

  const publishedCount = items.filter((c) => c.is_published).length;
  const draftCount = items.length - publishedCount;

  return (
    <>
      <section className="courses-section" aria-labelledby="courses-list-title">
        <div className="section-head">
          <div>
            <h2 className="section-title" id="courses-list-title">
              Cursos configurados
            </h2>
            <p className="section-meta">
              Administra la información base, el horario y el estado de publicación.
            </p>
          </div>
          <div className="stats-row" aria-label="Resumen de cursos">
            <span className="stat-pill">
              <span className="stat-dot" aria-hidden="true" />
              <strong>{publishedCount}</strong> publicados
            </span>
            <span className="stat-pill">
              <span className="stat-dot gold" aria-hidden="true" />
              <strong>{draftCount}</strong> borradores
            </span>
            <span className="stat-pill">
              <strong>{items.length}</strong> total
            </span>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              ✦
            </div>
            <h3 className="empty-title">Aún no hay cursos</h3>
            <p className="empty-text">
              Crea el primer curso con su hora de envío. Luego podrás agregarle
              lecciones y publicar cuando esté listo.
            </p>
          </div>
        ) : (
          <ul className="course-list">
            {items.map((course) => (
              <li key={course.id}>
                <CourseCard course={course} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CoursesLoading() {
  return (
    <section className="courses-section" aria-label="Cargando cursos">
      <div className="section-head">
        <div>
          <h2 className="section-title">Cursos configurados</h2>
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

export default function CoursesPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Gestión de contenido</p>
          <h1 className="page-title">Cursos</h1>
          <p className="page-lead">
            Crea y configura los cursos que se enviarán por WhatsApp. Cada curso
            define su horario local y puede publicarse cuando esté listo.
          </p>
        </div>
      </div>

      <CourseCreateForm />

      <Suspense fallback={<CoursesLoading />}>
        <CoursesPanel />
      </Suspense>
    </div>
  );
}
