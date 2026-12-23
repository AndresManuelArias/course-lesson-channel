"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  deleteLessonAction,
  updateLessonAction,
  type LessonDeleteState,
  type LessonFormState,
} from "./actions";
import { playUiSound } from "../../../sound-ui";

export type LessonItemData = {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  content_type: string;
  media_url: string | null;
  external_url: string | null;
  caption: string | null;
  created_at: string;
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

const CONTENT_TYPE_LABELS: Record<string, string> = {
  audio: "Audio",
  video: "Video",
  image: "Imagen",
  document: "Documento",
  link: "Enlace",
};

const CONTENT_TYPE_ICONS: Record<string, string> = {
  audio: "♫",
  video: "▶",
  image: "🖼",
  document: "📄",
  link: "↗",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function resourceForLesson(lesson: LessonItemData): { label: string; url: string } | null {
  const primary = lesson.content_type === "link" ? lesson.external_url : lesson.media_url;
  const secondary = lesson.content_type === "link" ? lesson.media_url : lesson.external_url;
  const url = primary || secondary;
  if (!url) return null;
  return {
    label: lesson.content_type === "link" ? "Abrir enlace" : "Ver recurso",
    url,
  };
}

function kindForContentType(contentType: string): AttachKind {
  if (contentType === "link") return "link";
  if (contentType === "audio") return "audio";
  if (contentType === "image" || contentType === "video") return "photo_video";
  return "document";
}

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

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
      {pending ? "Guardando..." : "Guardar cambios"}
    </button>
  );
}

function DeleteButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-danger btn-sm" disabled={pending}>
      {pending ? "Eliminando..." : "Eliminar"}
    </button>
  );
}

const initialUpdateState: LessonFormState = { status: "idle", message: "" };
const initialDeleteState: LessonDeleteState = { status: "idle", message: "" };

export function LessonItem({
  lesson,
  courseId,
}: {
  lesson: LessonItemData;
  courseId: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const attachBtnRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [openMenu, setOpenMenu] = useState(false);

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpenMenu(false); attachBtnRef.current?.focus(); }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpenMenu(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [openMenu]);
  const [selectedKind, setSelectedKind] = useState<AttachKind>(
    kindForContentType(lesson.content_type),
  );
  const [selectedFileName, setSelectedFileName] = useState("");
  const [contentType, setContentType] = useState(lesson.content_type);
  const [keepResource, setKeepResource] = useState(true);
  const [editSession, setEditSession] = useState(0);

  const [updateState, updateAction] = useActionState<LessonFormState, FormData>(
    async (prev, formData) => {
      const result = await updateLessonAction(prev, formData);
      if (result.status === "success") {
        playUiSound("success");
        setEditing(false);
        setOpenMenu(false);
        setSelectedFileName("");
        setKeepResource(true);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialUpdateState,
  );

  const [deleteState, deleteAction] = useActionState<LessonDeleteState, FormData>(
    async (prev, formData) => {
      const result = await deleteLessonAction(prev, formData);
      if (result.status === "error") playUiSound("error");
      if (result.status === "success") playUiSound("success");
      return result;
    },
    initialDeleteState,
  );

  const resource = resourceForLesson(lesson);
  const typeLabel = CONTENT_TYPE_LABELS[lesson.content_type] ?? lesson.content_type;
  const typeIcon = CONTENT_TYPE_ICONS[lesson.content_type] ?? "•";
  const currentResourceLabel = resource
    ? resource.url
    : "Sin recurso actual.";

  function resetEditState() {
    setSelectedKind(kindForContentType(lesson.content_type));
    setContentType(lesson.content_type);
    setSelectedFileName("");
    setKeepResource(true);
    setOpenMenu(false);
    setEditSession((n) => n + 1);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handlePickKind(kind: AttachKind) {
    setSelectedKind(kind);
    setOpenMenu(false);
    setSelectedFileName("");
    setKeepResource(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setContentType(contentTypeForKind(kind, null));
    playUiSound("tap");
    if (kind !== "link") {
      setTimeout(() => fileInputRef.current?.click(), 0);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFileName(file?.name ?? "");
    setKeepResource(false);
    if (selectedKind) {
      setContentType(contentTypeForKind(selectedKind, file));
    }
  }

  function handleDeleteSubmit(e: React.FormEvent<HTMLFormElement>) {
    const ok = window.confirm(
      `¿Eliminar la lección "${lesson.title}"? Esta acción no se puede deshacer.`,
    );
    if (!ok) {
      e.preventDefault();
      playUiSound("tap");
    }
  }

  return (
    <li className="lesson-card">
      <div className="lesson-order" aria-label={`Orden ${lesson.order_index}`}>
        <span className="lesson-order-number">{lesson.order_index}</span>
        <span className="lesson-order-label">orden</span>
      </div>

      <div className="lesson-main">
        <div className="lesson-title-row">
          <h3 className="lesson-title">{lesson.title}</h3>
          <div className="lesson-title-actions">
            <span className={`badge lesson-type-badge lesson-type-${lesson.content_type}`}>
              <span aria-hidden="true">{typeIcon}</span>
              {typeLabel}
            </span>
          </div>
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
            <span className="lesson-muted">Creada: {formatDate(lesson.created_at)}</span>
          </span>
        </div>

        <div className="lesson-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const next = !editing;
              setEditing(next);
              if (next) {
                resetEditState();
                playUiSound("tap");
              } else {
                playUiSound("tap");
              }
            }}
            aria-expanded={editing}
            aria-controls={`edit-lesson-${lesson.id}`}
          >
            {editing ? "Cerrar edición" : "Editar"}
          </button>

          <form action={deleteAction} onSubmit={handleDeleteSubmit} className="inline-form">
            <input type="hidden" name="lessonId" value={lesson.id} />
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="lessonTitle" value={lesson.title} />
            <DeleteButton />
          </form>
        </div>

        {deleteState.status === "error" && (
          <div className="notice notice-error" role="alert" aria-live="polite">
            <span aria-hidden="true">!</span>
            <span>{deleteState.message}</span>
          </div>
        )}
        {deleteState.status === "success" && (
          <div className="notice notice-success" role="status" aria-live="polite">
            <span aria-hidden="true">✓</span>
            <span>{deleteState.message}</span>
          </div>
        )}

        {editing && (
          <div className="edit-panel lesson-edit-panel" id={`edit-lesson-${lesson.id}`}>
            <div className="edit-panel-header">
              <h4 className="edit-panel-title">Editar lección</h4>
            </div>

            <form key={editSession} ref={formRef} action={updateAction} className="lesson-form">
              <input type="hidden" name="lessonId" value={lesson.id} />
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="content_type" value={contentType} />
              <input type="hidden" name="keep_resource" value={keepResource ? "1" : "0"} />

              <div className="form-grid">
                <div className="field">
                  <label className="label" htmlFor={`lesson-order-${lesson.id}`}>
                    Orden <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`lesson-order-${lesson.id}`}
                    name="order_index"
                    type="number"
                    className="input"
                    min={1}
                    step={1}
                    required
                    defaultValue={lesson.order_index}
                    inputMode="numeric"
                  />
                </div>

                <div className="field">
                  <label className="label" htmlFor={`lesson-title-${lesson.id}`}>
                    Título <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`lesson-title-${lesson.id}`}
                    name="title"
                    type="text"
                    className="input"
                    defaultValue={lesson.title}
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
                      {keepResource ? (
                        <p className="field-help" style={{ margin: 0 }}>
                          Recurso actual: <strong>{currentResourceLabel}</strong>{" "}
                          <span className="lesson-muted">(usa + para cambiarlo)</span>
                        </p>
                      ) : selectedKind === "link" ? (
                        <p className="field-help" style={{ margin: 0 }}>
                          Tipo: <strong>Enlace</strong>. Pega la URL abajo.
                        </p>
                      ) : (
                        <p className="field-help" style={{ margin: 0 }}>
                          {selectedFileName ? (
                            <>Archivo nuevo: <strong>{selectedFileName}</strong></>
                          ) : (
                            <>Tipo: <strong>{KIND_LABELS[selectedKind]}</strong>. Selecciona un archivo para reemplazar el recurso.</>
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    id={`lesson-resource-file-${lesson.id}`}
                    name="resource_file"
                    type="file"
                    className="sr-only-input"
                    accept={selectedKind ? acceptForKind(selectedKind) : undefined}
                    onChange={handleFileChange}
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                </div>

                {!keepResource && selectedKind !== "link" && (
                  <div className="field full">
                    <label className="label" htmlFor={`lesson-resource-url-${lesson.id}`}>
                      URL del recurso (opcional si subes archivo)
                    </label>
                    <input
                      id={`lesson-resource-url-${lesson.id}`}
                      name="media_url"
                      type="url"
                      className="input"
                      placeholder="https://... (o usa un archivo)"
                      inputMode="url"
                      autoComplete="off"
                      defaultValue={lesson.media_url ?? ""}
                    />
                    <div className="lesson-inline-actions" style={{ marginTop: 8 }}>
                      {!selectedFileName && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          Elegir archivo
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          resetEditState();
                          playUiSound("tap");
                        }}
                      >
                        Mantener recurso actual
                      </button>
                    </div>
                  </div>
                )}

                {!keepResource && selectedKind === "link" && (
                  <div className="field full">
                    <label className="label" htmlFor={`lesson-resource-url-${lesson.id}`}>
                      URL del enlace <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id={`lesson-resource-url-${lesson.id}`}
                      name="external_url"
                      type="url"
                      className="input"
                      placeholder="https://ejemplo.com/recurso"
                      inputMode="url"
                      autoComplete="off"
                      required
                      defaultValue={lesson.external_url ?? lesson.media_url ?? ""}
                    />
                    <div className="lesson-inline-actions" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          resetEditState();
                          playUiSound("tap");
                        }}
                      >
                        Mantener recurso actual
                      </button>
                    </div>
                  </div>
                )}

                <div className="field full">
                  <label className="label" htmlFor={`lesson-caption-${lesson.id}`}>
                    Mensaje acompañante <span className="label-hint">(opcional)</span>
                  </label>
                  <textarea
                    id={`lesson-caption-${lesson.id}`}
                    name="caption"
                    className="textarea"
                    defaultValue={lesson.caption ?? ""}
                    maxLength={1000}
                    rows={2}
                  />
                </div>
              </div>

              {updateState.status === "error" && (
                <div className="notice notice-error" role="alert" aria-live="polite">
                  <span aria-hidden="true">!</span>
                  <span>{updateState.message}</span>
                </div>
              )}

              <div className="form-actions">
                <SaveButton />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setEditing(false);
                    resetEditState();
                    playUiSound("tap");
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </li>
  );
}
