/**
 * UI-only error mapper. Converts known use-case/domain messages into
 * friendly Spanish copy. Unknown/internal errors fall back to a generic
 * message so we never leak internal details to the admin UI.
 */
export function toUserErrorMessage(error: unknown, fallback: string): string {
  const message =
    error instanceof Error && typeof error.message === "string"
      ? error.message.trim()
      : "";

  if (!message) return fallback;

  const exact: Record<string, string> = {
    "Course title is required": "El título del curso es obligatorio.",
    "Course title cannot be empty": "El título del curso no puede estar vacío.",
    "Course send_time_local is required": "La hora de envío del curso es obligatoria.",
    "Course send_time_local cannot be empty":
      "La hora de envío del curso es obligatoria.",
    "Lesson title is required": "El título de la lección es obligatorio.",
    "Lesson title cannot be empty": "El título de la lección no puede estar vacío.",
    "Lesson order_index must be a positive integer":
      "El orden de la lección debe ser un número entero mayor o igual a 1.",
    "User name is required": "El nombre es obligatorio.",
    "User whatsapp_phone is required": "El número de WhatsApp es obligatorio.",
    "User timezone is required": "La zona horaria es obligatoria.",
    "Either enrollmentId or userId is required":
      "Selecciona un usuario o una inscripción para consultar entregas.",
  };

  const exactMatch = exact[message];
  if (exactMatch) return exactMatch;

  // Pattern-based messages (contain dynamic IDs/values).
  if (/^Course not found/i.test(message)) return "No se encontró el curso.";
  if (/^Lesson not found/i.test(message)) return "No se encontró la lección.";
  if (/^User not found/i.test(message)) return "No se encontró el usuario.";
  if (/^Enrollment not found/i.test(message)) return "No se encontró la inscripción.";
  if (/^User already exists for whatsapp_phone/i.test(message))
    return "Ya existe un usuario registrado con ese número de WhatsApp.";
  if (/^Enrollment already exists/i.test(message))
    return "Este usuario ya está inscrito en ese curso.";
  if (/^Lesson order_index .* already exists/i.test(message))
    return "Ya existe una lección con ese orden en este curso. Elige otro número.";
  if (/^Cannot enroll/i.test(message))
    return "No se pudo completar la inscripción. Verifica los datos e intenta de nuevo.";

  // Unknown/internal error: do not leak raw message.
  return fallback;
}
