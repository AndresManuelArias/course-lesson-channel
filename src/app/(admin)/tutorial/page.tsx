import Link from "next/link";

export const metadata = {
  title: "Guía rápida | Holy Course Bible",
};

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="card" style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            display: "inline-grid",
            placeItems: "center",
            background: "var(--surface-2, #eef2ff)",
            color: "var(--text, #111827)",
            fontWeight: 700,
            fontSize: 13,
            border: "1px solid var(--border, #dbe2ea)",
            flex: "0 0 auto",
          }}
        >
          {number}
        </span>
        <h3 style={{ margin: 0, fontSize: 16 }}>{title}</h3>
      </div>
      <div style={{ display: "grid", gap: 8, color: "var(--muted, #4b5563)", lineHeight: 1.55 }}>
        {children}
      </div>
    </article>
  );
}

export default function TutorialPage() {
  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Ayuda</p>
            <h1 className="page-title">Guía rápida de uso</h1>
            <p className="page-subtitle">
              Sigue este orden para configurar WhatsApp, crear un curso, registrar usuarios y empezar a enviar lecciones.
            </p>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Paso a paso</p>
            <h2 className="section-title">Configuración inicial</h2>
          </div>
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <Step number={1} title="Conecta WhatsApp (Baileys)">
            <p style={{ margin: 0 }}>
              Ve a <Link href="/whatsapp">WhatsApp</Link> y haz clic en <strong>Conectar / Generar QR</strong>.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Escanea el QR con el WhatsApp que enviará los mensajes.</li>
              <li>Espera a ver el estado <strong>Conectado</strong>.</li>
              <li>Opcional: usa <strong>Enviar prueba</strong> para confirmar el envío.</li>
            </ul>
          </Step>

          <Step number={2} title="Crea un curso">
            <p style={{ margin: 0 }}>
              Ve a <Link href="/courses">Cursos</Link> y completa el formulario de creación.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Define <strong>título</strong>, <strong>descripción</strong> y <strong>hora de envío</strong>.</li>
              <li>Guarda el curso.</li>
              <li>Entra al curso para agregar lecciones (audio, video, imagen, documento o enlace).</li>
              <li>Cuando esté listo, publícalo para habilitar envíos automáticos.</li>
            </ul>
          </Step>

          <Step number={3} title="Crea un usuario">
            <p style={{ margin: 0 }}>
              Ve a <Link href="/users">Usuarios</Link> y registra al estudiante.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Ingresa nombre y número de WhatsApp (con prefijo de país).</li>
              <li>Selecciona la zona horaria correcta (para respetar la hora de envío).</li>
              <li>Marca el usuario como <strong>Activo</strong> y con <strong>opt-in</strong> (consentimiento) para que pueda recibir mensajes.</li>
            </ul>
          </Step>

          <Step number={4} title="Vincula el usuario a un curso">
            <p style={{ margin: 0 }}>
              En <Link href="/users">Usuarios</Link>, dentro de la tarjeta del usuario:
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Elige el curso en el selector.</li>
              <li>Haz clic en <strong>Inscribir</strong>.</li>
              <li>Verás la inscripción en la lista de cursos del usuario.</li>
              <li>Si necesitas quitarlo, usa <strong>Desinscribir</strong>.</li>
            </ul>
          </Step>

          <Step number={5} title="Revisa entregas y reintentos">
            <p style={{ margin: 0 }}>
              Ve a <Link href="/deliveries">Entregas</Link> para monitorear el estado.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>El cron automático procesa envíos cada minuto (según hora del curso y zona horaria del usuario).</li>
              <li>Si una entrega quedó pendiente, usa la acción de envío cuando esté disponible.</li>
              <li>Si un usuario no recibe mensajes, confirma que esté <strong>Activo</strong>, con <strong>opt-in</strong> y con WhatsApp conectado.</li>
            </ul>
          </Step>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Consejos</p>
            <h2 className="section-title">Problemas comunes</h2>
          </div>
        </div>
        <div className="card" style={{ display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}><strong>No se envía la lección:</strong> revisa que WhatsApp esté conectado y que el usuario esté activo + opt-in.</p>
          <p style={{ margin: 0 }}><strong>Error de sesión Baileys cerrada:</strong> vuelve a conectar en la sección WhatsApp y escanea el QR.</p>
          <p style={{ margin: 0 }}><strong>La hora no coincide:</strong> verifica la zona horaria del usuario y la hora configurada en el curso.</p>
        </div>
      </section>
    </div>
  );
}
