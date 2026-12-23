"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { createLessonAction, type LessonFormState } from "./actions";
import { playUiSound } from "../../../sound-ui";

const initialLessonFormState: LessonFormState = {
  status: "idle",
  message: "",
};

type AttachKind = "document" | "photo_video" | "audio" | "link";

const KIND_LABELS: Record<AttachKind, string> = {
  document: "Documento",
  photo_video: "Fotos y videos",
  audio: "Audio",
  link: "Enlace",
};

const KIND_ICONS: Record<AttachKind, string> = {
  document: "📄",
  photo_video: "🖼️",
  audio: "🎵",
  link: "🔗",
};

function acceptForKind(kind: AttachKind): string {
  switch (kind) {
    case "audio":
      // Include video/mp4 (.mp4) because some audio files are stored as mp4 containers.
      return "audio/*,audio/mp4,.mp3,.m4a,.wav,.ogg,.aac,.mp4,video/mp4";
    case "photo_video":
      return "image/*,video/*";
    case "document":
      return ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar,.csv,application/*";
    case "link":
      return "";
  }
}

function contentTypeForKind(kind: AttachKind, file: File | null): string {
  if (kind === "link") return "link";
  if (kind === "audio") return "audio";
  if (kind === "document") return "document";
  if (kind === "photo_video") {
    if (file?.type.startsWith("image/")) return "image";
    return "video";
  }
  return "link";
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? "Guardando..." : "Agregar lección"}
    </button>
  );
}

export function LessonCreateForm({
  courseId,
  suggestedOrderIndex,
}: {
  courseId: string;
  suggestedOrderIndex: number;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const attachBtnRef = useRef<HTMLButtonElement>(null);
  const [openMenu, setOpenMenu] = useState(false);
  const [selectedKind, setSelectedKind] = useState<AttachKind | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [contentType, setContentType] = useState<string>("");

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(false);
        attachBtnRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [openMenu]);

  const [state, formAction] = useActionState<LessonFormState, FormData>(
    async (prev, formData) => {
      const result = await createLessonAction(prev, formData);
      if (result.status === "success") {
        formRef.current?.reset();
        const currentOrder = Number(formData.get("order_index"));
        if (Number.isFinite(currentOrder) && formRef.current) {
          const orderInput = formRef.current.elements.namedItem(
            "order_index",
          ) as HTMLInputElement | null;
          if (orderInput) orderInput.value = String(currentOrder + 1);
        }
        setSelectedKind(null);
        setSelectedFileName("");
        setContentType("");
        setOpenMenu(false);
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialLessonFormState,
  );

  function handlePickKind(kind: AttachKind) {
    setSelectedKind(kind);
    setOpenMenu(false);
    setSelectedFileName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setContentType(contentTypeForKind(kind, null));
    playUiSound("tap");

    if (kind !== "link") {
      // Open native file picker after state updates.
      setTimeout(() => fileInputRef.current?.click(), 0);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFileName(file?.name ?? "");
    if (selectedKind) {
      setContentType(contentTypeForKind(selectedKind, file));
    }
  }

  return (
    <section className="panel" aria-labelledby="create-lesson-title">
      <div className="panel-header">
        <div>
          <p className="page-eyebrow" style={{ marginBottom: 8 }}>
            Nueva lección
          </p>
          <h2 className="panel-title" id="create-lesson-title">
            Agregar lección al curso
          </h2>
          <p className="panel-sub">
            Completa lo básico y adjunta el contenido como en WhatsApp.
          </p>
        </div>
      </div>

      <div className="panel-body">
        <form ref={formRef} action={formAction} className="lesson-form">
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="content_type" value={contentType} />

          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="lesson-order">
                Orden <span aria-hidden="true">*</span>
              </label>
              <input
                id="lesson-order"
                name="order_index"
                type="number"
                className="input"
                min={1}
                step={1}
                required
                defaultValue={suggestedOrderIndex}
                inputMode="numeric"
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="lesson-title">
                Título <span aria-hidden="true">*</span>
              </label>
              <input
                id="lesson-title"
                name="title"
                type="text"
                className="input"
                placeholder="Ej. Día 1: La creación"
                required
                maxLength={160}
                autoComplete="off"
              />
            </div>

            <div className="field full">
              <span className="label">Contenido de la lección</span>
              <div className="attach-row">
                <div className="attach-menu-wrap" ref={menuRef}>
                  <button
                    ref={attachBtnRef}
                    type="button"
                    className="attach-btn"
                    aria-label="Adjuntar contenido"
                    aria-haspopup="menu"
                    aria-expanded={openMenu}
                    onClick={() => {
                      setOpenMenu((v) => !v);
                      playUiSound("tap");
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  </button>

                  {openMenu && (
                    <div className="attach-menu" role="menu" aria-label="Tipo de contenido">
                      {(Object.keys(KIND_LABELS) as AttachKind[]).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          role="menuitem"
                          className={`attach-menu-item ${selectedKind === kind ? "active" : ""}`}
                          onClick={() => handlePickKind(kind)}
                        >
                          <span className="attach-menu-icon" aria-hidden="true">{KIND_ICONS[kind]}</span>
                          <span>{KIND_LABELS[kind]}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="attach-summary">
                  {!selectedKind && (
                    <p className="field-help" style={{ margin: 0 }}>
                      Toca <strong>+</strong> para adjuntar: documento, foto/video, audio o enlace.
                    </p>
                  )}
                  {selectedKind && selectedKind !== "link" && (
                    <p className="field-help" style={{ margin: 0 }}>
                      {selectedFileName ? (
                        <>Archivo seleccionado: <strong>{selectedFileName}</strong></>
                      ) : (
                        <>Tipo: <strong>{KIND_LABELS[selectedKind]}</strong>. Selecciona un archivo de tu equipo.</>
                      )}
                    </p>
                  )}
                  {selectedKind === "link" && (
                    <p className="field-help" style={{ margin: 0 }}>
                      Tipo: <strong>Enlace</strong>. Pega la URL abajo.
                    </p>
                  )}
                </div>
              </div>

              <input
                ref={fileInputRef}
                id="lesson-resource-file"
                name="resource_file"
                type="file"
                className="sr-only-input"
                accept={selectedKind ? acceptForKind(selectedKind) : undefined}
                onChange={handleFileChange}
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>

            {selectedKind === "link" && (
              <div className="field full">
                <label className="label" htmlFor="lesson-resource-url">
                  URL del enlace <span aria-hidden="true">*</span>
                </label>
                <input
                  id="lesson-resource-url"
                  name="external_url"
                  type="url"
                  className="input"
                  placeholder="https://ejemplo.com/recurso"
                  inputMode="url"
                  autoComplete="off"
                  required
                />
              </div>
            )}

            {selectedKind && selectedKind !== "link" && !selectedFileName && (
              <div className="field full">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Elegir archivo
                </button>
              </div>
            )}

            <div className="field full">
              <label className="label" htmlFor="lesson-caption">
                Mensaje acompañante <span className="label-hint">(opcional)</span>
              </label>
              <textarea
                id="lesson-caption"
                name="caption"
                className="textarea"
                placeholder="Texto que acompañará la lección..."
                maxLength={1000}
                rows={2}
              />
            </div>
          </div>

          {state.status !== "idle" && (
            <div
              className={`notice ${state.status === "success" ? "notice-success" : "notice-error"}`}
              role={state.status === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              <span aria-hidden="true">{state.status === "success" ? "✓" : "!"}</span>
              <span>{state.message}</span>
            </div>
          )}

          <div className="form-actions">
            <SubmitButton />
            <p className="field-help" style={{ margin: 0 }}>
              Selecciona un tipo de contenido con el botón <strong>+</strong>.
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
