"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { playUiSound } from "../sound-ui";

export type WhatsAppPanelUser = {
  id: string;
  name: string;
  whatsapp_phone: string;
  is_active: boolean;
};

type ChannelStatus =
  | "disconnected"
  | "connecting"
  | "qr"
  | "connected"
  | "logged_out"
  | "unsupported";

type TestMessageStatus = {
  providerMessageId: string;
  toPhone: string;
  sentAt: string;
  readAt: string | null;
};

type ChannelSnapshot = {
  provider?: string;
  status: ChannelStatus;
  qr: string | null;
  qrDataUrl: string | null;
  user: { id?: string; name?: string } | null;
  recentTestMessages?: TestMessageStatus[];
  message?: string;
  error?: string;
};

type SendResult = {
  ok: boolean;
  message: string;
  tone: "success" | "error";
  providerMessageId?: string;
};

const POLL_MS = 2500;

function statusLabel(status: ChannelStatus): string {
  switch (status) {
    case "connected":
      return "Conectado";
    case "connecting":
      return "Conectando";
    case "qr":
      return "Esperando escaneo QR";
    case "logged_out":
      return "Sesión cerrada";
    case "disconnected":
      return "Desconectado";
    case "unsupported":
      return "No disponible";
    default:
      return status;
  }
}

function statusTone(
  status: ChannelStatus,
): "success" | "warn" | "danger" | "muted" {
  switch (status) {
    case "connected":
      return "success";
    case "connecting":
    case "qr":
      return "warn";
    case "logged_out":
    case "unsupported":
      return "danger";
    case "disconnected":
    default:
      return "muted";
  }
}

function shouldPoll(status: ChannelStatus): boolean {
  return status === "connecting" || status === "qr";
}

function normalizeTestMessages(value: unknown): TestMessageStatus[] {
  if (!Array.isArray(value)) return [];
  const out: TestMessageStatus[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    if (typeof r.providerMessageId !== "string" || !r.providerMessageId) continue;
    if (typeof r.toPhone !== "string") continue;
    if (typeof r.sentAt !== "string") continue;
    out.push({
      providerMessageId: r.providerMessageId,
      toPhone: r.toPhone,
      sentAt: r.sentAt,
      readAt: typeof r.readAt === "string" ? r.readAt : null,
    });
  }
  return out;
}

function normalizeSnapshot(value: unknown): ChannelSnapshot | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const status = record.status;
  const valid: ChannelStatus[] = [
    "disconnected",
    "connecting",
    "qr",
    "connected",
    "logged_out",
    "unsupported",
  ];
  if (typeof status !== "string" || !valid.includes(status as ChannelStatus)) {
    return null;
  }
  const userRaw = record.user;
  const user =
    typeof userRaw === "object" && userRaw !== null && !Array.isArray(userRaw)
      ? (userRaw as { id?: string; name?: string })
      : null;

  return {
    provider: typeof record.provider === "string" ? record.provider : undefined,
    status: status as ChannelStatus,
    qr: typeof record.qr === "string" ? record.qr : null,
    qrDataUrl: typeof record.qrDataUrl === "string" ? record.qrDataUrl : null,
    user,
    recentTestMessages: normalizeTestMessages(record.recentTestMessages),
    message: typeof record.message === "string" ? record.message : undefined,
    error: typeof record.error === "string" ? record.error : undefined,
  };
}

async function readSnapshot(response: Response): Promise<ChannelSnapshot | null> {
  try {
    const data = (await response.json()) as unknown;
    return normalizeSnapshot(data);
  } catch {
    return null;
  }
}

export function WhatsAppChannelPanel({
  provider,
  users,
}: {
  provider: string;
  users: WhatsAppPanelUser[];
}) {
  const [snapshot, setSnapshot] = useState<ChannelSnapshot>({
    status: provider === "baileys" ? "disconnected" : "unsupported",
    qr: null,
    qrDataUrl: null,
    user: null,
    provider,
  });
  const [loadingStatus, setLoadingStatus] = useState(provider === "baileys");
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState(users[0]?.id ?? "");
  const [testMessage, setTestMessage] = useState(
    "Hola 👋 Este es un mensaje de prueba de Holy Course Bible (canal Baileys).",
  );
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [trackedTestMessageId, setTrackedTestMessageId] = useState<string | null>(
    null,
  );

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const readPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const snapshotRef = useRef<ChannelSnapshot>(snapshot);
  const mountedRef = useRef(true);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const stopReadPolling = useCallback(() => {
    if (readPollRef.current) {
      clearInterval(readPollRef.current);
      readPollRef.current = null;
    }
  }, []);

  const applySnapshot = useCallback((next: ChannelSnapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
    setStatusError(next.error ?? null);
    if (!shouldPoll(next.status)) {
      stopPolling();
    }
  }, [stopPolling]);

  const fetchStatus = useCallback(
    async (mode: "initial" | "refresh" | "poll" = "refresh") => {
      if (provider !== "baileys") return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const response = await fetch("/api/whatsapp/baileys/status", {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        const next = await readSnapshot(response);
        if (!mountedRef.current) return;
        if (!next) {
          setStatusError("No se pudo leer el estado del canal.");
          return;
        }
        applySnapshot(next);
        if (!response.ok && next.error) {
          setStatusError(next.error);
        }
      } catch {
        if (!mountedRef.current) return;
        if (mode !== "poll") {
          setStatusError("No se pudo consultar el estado del canal. Intenta de nuevo.");
        }
      } finally {
        if (!mountedRef.current) return;
        if (mode === "initial") setLoadingStatus(false);
        if (mode === "refresh") setRefreshing(false);
      }
    },
    [applySnapshot, provider],
  );

  const startPolling = useCallback(() => {
    if (pollRef.current) return;
    pollRef.current = setInterval(() => {
      void fetchStatus("poll");
    }, POLL_MS);
  }, [fetchStatus]);

  useEffect(() => {
    mountedRef.current = true;
    if (provider !== "baileys") {
      return () => {
        mountedRef.current = false;
      };
    }

    void (async () => {
      await fetchStatus("initial");
    })();

    return () => {
      mountedRef.current = false;
      stopPolling();
      stopReadPolling();
    };
  }, [fetchStatus, provider, stopPolling, stopReadPolling]);

  useEffect(() => {
    if (provider !== "baileys") return;
    if (shouldPoll(snapshot.status)) {
      startPolling();
    } else {
      stopPolling();
    }
  }, [provider, snapshot.status, startPolling, stopPolling]);

  const trackedTestMessage =
    trackedTestMessageId
      ? (snapshot.recentTestMessages ?? []).find(
          (m) => m.providerMessageId === trackedTestMessageId,
        ) ?? null
      : null;

  const startReadPolling = useCallback(
    (messageId: string) => {
      if (readPollRef.current) return;
      readPollRef.current = setInterval(() => {
        const current = snapshotRef.current.recentTestMessages ?? [];
        const msg = current.find((m) => m.providerMessageId === messageId);
        if (msg?.readAt) {
          if (readPollRef.current) {
            clearInterval(readPollRef.current);
            readPollRef.current = null;
          }
          return;
        }
        void fetchStatus("poll");
      }, POLL_MS);
    },
    [fetchStatus],
  );

  useEffect(() => {
    if (!trackedTestMessageId) {
      stopReadPolling();
      return;
    }
    if (trackedTestMessage?.readAt) {
      stopReadPolling();
      return;
    }
    startReadPolling(trackedTestMessageId);
  }, [
    trackedTestMessageId,
    trackedTestMessage?.readAt,
    startReadPolling,
    stopReadPolling,
  ]);

  const handleConnect = async () => {
    setConnecting(true);
    setStatusError(null);
    setSendResult(null);
    try {
      const response = await fetch("/api/whatsapp/baileys/connect", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const next = await readSnapshot(response);
      if (!mountedRef.current) return;
      if (next) {
        applySnapshot(next);
        if (shouldPoll(next.status)) startPolling();
      }
      if (!response.ok) {
        const msg =
          next?.error ||
          next?.message ||
          "No se pudo iniciar la conexión del canal.";
        setStatusError(msg);
        playUiSound("error");
        return;
      }
      playUiSound("tap");
    } catch {
      if (!mountedRef.current) return;
      setStatusError("No se pudo iniciar la conexión del canal. Intenta de nuevo.");
      playUiSound("error");
    } finally {
      if (mountedRef.current) setConnecting(false);
    }
  };

  const handleSendTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSendResult(null);
    setTrackedTestMessageId(null);
    stopReadPolling();

    const userId = selectedUserId.trim();
    const message = testMessage.trim();
    if (!userId) {
      setSendResult({
        ok: false,
        tone: "error",
        message: "Selecciona un usuario para enviar la prueba.",
      });
      playUiSound("error");
      return;
    }
    if (!message) {
      setSendResult({
        ok: false,
        tone: "error",
        message: "Escribe un mensaje de prueba.",
      });
      playUiSound("error");
      return;
    }

    setSending(true);
    try {
      const response = await fetch("/api/whatsapp/baileys/test-send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ userId, message }),
      });

      const data = (await response.json().catch(() => null)) as
        | Record<string, unknown>
        | null;

      if (!mountedRef.current) return;

      if (!response.ok) {
        const err =
          (data && typeof data.error === "string" && data.error) ||
          "No se pudo enviar el mensaje de prueba.";
        setSendResult({ ok: false, tone: "error", message: err });
        playUiSound("error");
        return;
      }

      const to = data && typeof data.to === "string" ? data.to : "el usuario";
      const name =
        data && typeof data.userName === "string" && data.userName
          ? ` (${data.userName})`
          : "";
      const providerMessageId =
        data && typeof data.providerMessageId === "string"
          ? data.providerMessageId
          : null;
      setSendResult({
        ok: true,
        tone: "success",
        message: `Mensaje de prueba enviado a ${to}${name}.`,
        providerMessageId: providerMessageId ?? undefined,
      });
      if (providerMessageId) {
        setTrackedTestMessageId(providerMessageId);
        void fetchStatus("poll");
      }
      playUiSound("success");
    } catch {
      if (!mountedRef.current) return;
      setSendResult({
        ok: false,
        tone: "error",
        message: "No se pudo enviar el mensaje de prueba. Intenta de nuevo.",
      });
      playUiSound("error");
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const tone = statusTone(snapshot.status);
  const isBaileys = provider === "baileys";

  return (
    <div className="wa-stack">
      <section className="panel" aria-labelledby="wa-channel-title">
        <div className="panel-header wa-panel-header">
          <div>
            <h2 className="panel-title" id="wa-channel-title">
              Conexión del canal
            </h2>
            <p className="panel-sub">
              {isBaileys
                ? "Vincula WhatsApp escaneando el QR con el dispositivo que enviará las lecciones."
                : "La conexión por QR solo está disponible para el proveedor Baileys."}
            </p>
          </div>
          {isBaileys ? (
            <div className="wa-header-actions">
              <span className={`badge wa-status-badge wa-status-badge-${tone}`}>
                <span className="badge-dot" aria-hidden="true" />
                {statusLabel(snapshot.status)}
              </span>
            </div>
          ) : null}
        </div>

        <div className="panel-body">
          {!isBaileys ? (
            <div className="notice notice-info" role="status">
              <div>
                <p style={{ margin: 0, fontWeight: 650, color: "var(--ink)" }}>
                  Proveedor activo: <code className="delivery-code">{provider}</code>
                </p>
                <p style={{ margin: "6px 0 0" }}>
                  Este panel de conexión por QR aplica cuando{" "}
                  <code className="delivery-code">WHATSAPP_PROVIDER=baileys</code>.
                  Con el proveedor actual, el envío se gestiona por el adaptador
                  configurado y no requiere vinculación por QR desde aquí.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="wa-status-grid" aria-label="Estado del canal">
                <div className="wa-status-item">
                  <span className="label">Proveedor</span>
                  <p className="wa-status-value">
                    <code className="delivery-code">baileys</code>
                  </p>
                </div>
                <div className="wa-status-item">
                  <span className="label">Estado</span>
                  <p className="wa-status-value">
                    <span className={`wa-inline-status wa-inline-status-${tone}`}>
                      <span className="wa-inline-dot" aria-hidden="true" />
                      {loadingStatus ? "Consultando..." : statusLabel(snapshot.status)}
                    </span>
                  </p>
                </div>
                <div className="wa-status-item">
                  <span className="label">Cuenta vinculada</span>
                  <p className="wa-status-value">
                    {snapshot.user?.name || snapshot.user?.id
                      ? (snapshot.user.name ?? snapshot.user.id)
                      : "—"}
                  </p>
                </div>
              </div>

              {statusError ? (
                <div className="notice notice-error" role="alert">
                  <p style={{ margin: 0 }}>{statusError}</p>
                </div>
              ) : null}

              {snapshot.message && !statusError ? (
                <div className="notice notice-info" role="status">
                  <p style={{ margin: 0 }}>{snapshot.message}</p>
                </div>
              ) : null}

              <div className="wa-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleConnect()}
                  disabled={connecting}
                >
                  {connecting
                    ? "Conectando..."
                    : snapshot.status === "connected"
                      ? "Reconectar / generar QR"
                      : "Conectar WhatsApp"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void fetchStatus("refresh")}
                  disabled={refreshing || loadingStatus}
                >
                  {refreshing ? "Actualizando..." : "Actualizar estado"}
                </button>
                {shouldPoll(snapshot.status) ? (
                  <span className="wa-poll-note" aria-live="polite">
                    <span className="wa-poll-dot" aria-hidden="true" />
                    Actualizando estado automáticamente cada {POLL_MS / 1000}s.
                  </span>
                ) : null}
              </div>

              {snapshot.status === "qr" && snapshot.qrDataUrl ? (
                <div className="wa-qr-block">
                  <div className="wa-qr-copy">
                    <p className="wa-qr-title">Escanea este código QR</p>
                    <p className="wa-qr-text">
                      Abre WhatsApp en tu teléfono, ve a{" "}
                      <strong>Dispositivos vinculados</strong> y escanea el código.
                      Cuando la vinculación se complete, este panel pasará a
                      “Conectado”.
                    </p>
                    <p className="wa-qr-hint">
                      El QR puede renovarse automáticamente; el estado se actualiza
                      solo mientras esté pendiente.
                    </p>
                  </div>
                  <div className="wa-qr-frame">
                    {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR from Baileys; next/image optimization not applicable */}
                    <img
                      src={snapshot.qrDataUrl}
                      alt="Código QR para vincular WhatsApp con Baileys"
                      width={320}
                      height={320}
                      className="wa-qr-image"
                    />
                  </div>
                </div>
              ) : null}

              {snapshot.status === "qr" && !snapshot.qrDataUrl ? (
                <div className="notice notice-info" role="status">
                  <p style={{ margin: 0 }}>
                    Se solicitó la conexión, pero el QR aún no está disponible.
                    Espera unos segundos o usa “Actualizar estado”.
                  </p>
                </div>
              ) : null}

              {snapshot.status === "connected" ? (
                <div className="notice notice-success" role="status">
                  <p style={{ margin: 0 }}>
                    Canal conectado. Ya puedes enviar un mensaje de prueba a un
                    usuario registrado.
                  </p>
                </div>
              ) : null}

              {snapshot.status === "logged_out" ? (
                <div className="notice notice-error" role="status">
                  <p style={{ margin: 0 }}>
                    La sesión de WhatsApp se cerró. Pulsa “Conectar WhatsApp” para
                    generar un nuevo QR.
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      {isBaileys ? (
        <section className="panel" aria-labelledby="wa-test-title">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" id="wa-test-title">
                Enviar mensaje de prueba
              </h2>
              <p className="panel-sub">
                Envía un mensaje manual a un usuario registrado para confirmar que
                el canal Baileys puede entregar mensajes.
              </p>
            </div>
          </div>
          <div className="panel-body">
            {snapshot.status !== "connected" ? (
              <div className="notice notice-info" role="status">
                <p style={{ margin: 0 }}>
                  Conecta el canal primero. El envío de prueba se habilita cuando
                  el estado sea <strong>Conectado</strong>.
                </p>
              </div>
            ) : null}

            <form className="form-grid wa-test-form" onSubmit={handleSendTest}>
              <div className="field">
                <label className="label" htmlFor="wa-test-user">
                  Usuario destinatario <span className="label-hint">(registrado)</span>
                </label>
                <select
                  id="wa-test-user"
                  name="userId"
                  className="select"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  disabled={snapshot.status !== "connected" || sending}
                >
                  <option value="">Selecciona un usuario…</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} ({user.whatsapp_phone})
                      {!user.is_active ? " — inactivo" : ""}
                    </option>
                  ))}
                </select>
                <p className="field-help">
                  Se usará el número de WhatsApp guardado en el usuario.
                </p>
              </div>

              <div className="field">
                <label className="label" htmlFor="wa-test-message">
                  Mensaje
                </label>
                <textarea
                  id="wa-test-message"
                  name="message"
                  className="input wa-textarea"
                  rows={4}
                  maxLength={1000}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  disabled={snapshot.status !== "connected" || sending}
                  placeholder="Escribe un mensaje de prueba..."
                />
                <p className="field-help">
                  Mensaje plano de prueba. No afecta inscripciones ni entregas.
                </p>
              </div>

              <div className="form-actions wa-form-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    sending ||
                    snapshot.status !== "connected" ||
                    users.length === 0
                  }
                >
                  {sending ? "Enviando prueba..." : "Enviar mensaje de prueba"}
                </button>
                {users.length === 0 ? (
                  <span className="field-help" style={{ margin: 0 }}>
                    No hay usuarios registrados. Crea uno en la sección Usuarios.
                  </span>
                ) : null}
              </div>
            </form>

            {sendResult ? (
              <div
                className={`notice ${sendResult.tone === "success" ? "notice-success" : "notice-error"}`}
                role={sendResult.tone === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                <p style={{ margin: 0 }}>{sendResult.message}</p>
              </div>
            ) : null}

            {trackedTestMessageId && sendResult?.ok ? (
              <div
                className={`notice ${trackedTestMessage?.readAt ? "notice-success" : "notice-info"}`}
                role="status"
                aria-live="polite"
              >
                <p style={{ margin: 0 }}>
                  {trackedTestMessage?.readAt ? (
                    <>
                      <strong>Leído.</strong> Confirmación recibida el{" "}
                      {new Date(trackedTestMessage.readAt).toLocaleString()}.
                    </>
                  ) : (
                    <>
                      <strong>Enviado.</strong> Esperando confirmación de lectura
                      (read receipt)...
                    </>
                  )}
                </p>
                <p style={{ margin: "6px 0 0", fontSize: "0.92em", opacity: 0.9 }}>
                  ID proveedor:{" "}
                  <code className="delivery-code">{trackedTestMessageId}</code>
                </p>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
