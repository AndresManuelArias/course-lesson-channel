import { Suspense } from "react";
import { getContainer } from "@/infrastructure/container";
import {
  WhatsAppChannelPanel,
  type WhatsAppPanelUser,
} from "./whatsapp-channel-panel";

export const metadata = {
  title: "WhatsApp | Holy Course Bible",
  description: "Conecta el canal de WhatsApp (Baileys) y envía mensajes de prueba.",
};

async function WhatsAppPanelLoader() {
  const container = getContainer();
  const provider = container.config.whatsapp.provider;
  const users = await container.useCases.listUsers.execute({});

  const orderedUsers = [...users].sort((a, b) => a.name.localeCompare(b.name));

  const panelUsers: WhatsAppPanelUser[] = orderedUsers.map((user) => ({
    id: user.id,
    name: user.name,
    whatsapp_phone: user.whatsapp_phone,
    is_active: user.is_active,
  }));

  return <WhatsAppChannelPanel provider={provider} users={panelUsers} />;
}

function WhatsAppPanelLoading() {
  return (
    <section className="panel" aria-label="Cargando canal de WhatsApp">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Canal de WhatsApp</h2>
          <p className="panel-sub">Cargando configuración...</p>
        </div>
      </div>
      <div className="panel-body">
        <div className="course-list" aria-hidden="true">
          <div className="skeleton skeleton-card" />
        </div>
      </div>
    </section>
  );
}

export default function WhatsAppPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Canal de mensajería</p>
          <h1 className="page-title">WhatsApp</h1>
          <p className="page-lead">
            Conecta el canal de WhatsApp por QR cuando uses el proveedor Baileys
            y envía un mensaje de prueba a un usuario registrado para validar la
            integración.
          </p>
        </div>
      </div>

      <Suspense fallback={<WhatsAppPanelLoading />}>
        <WhatsAppPanelLoader />
      </Suspense>
    </div>
  );
}
