import type { ReactNode } from "react";
import { Suspense } from "react";
import Link from "next/link";
import { AdminNav } from "./admin-nav";
import { SoundToggle } from "./sound-ui";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin-shell">
      <a className="skip-link" href="#admin-content">
        Saltar al contenido
      </a>
      <header className="admin-header">
        <div className="admin-header-inner">
          <Link className="brand-mark" href="/courses" aria-label="Ir a cursos">
            <span className="brand-icon" aria-hidden="true">
              ✦
            </span>
            <span>
              <span className="brand-name">Holy Course Bible</span>
              <span className="brand-sub">Panel de administración</span>
            </span>
          </Link>

          <Suspense fallback={<nav className="admin-nav" aria-label="Secciones del panel" />}>
            <AdminNav />
          </Suspense>

          <div className="header-actions">
            <SoundToggle />
          </div>
        </div>
      </header>

      <main id="admin-content" className="admin-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
