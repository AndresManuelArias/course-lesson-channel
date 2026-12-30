"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/courses", label: "Cursos" },
  { href: "/users", label: "Usuarios" },
  { href: "/deliveries", label: "Entregas" },
  { href: "/whatsapp", label: "WhatsApp" },
  { href: "/tutorial", label: "Guía" },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="admin-nav" aria-label="Secciones del panel">
      {links.map((link) => {
        const active =
          pathname === link.href || pathname.startsWith(link.href + "/");
        return (
          <Link
            key={link.href}
            href={link.href}
            className="nav-link"
            data-active={active ? "true" : "false"}
            aria-current={active ? "page" : undefined}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
