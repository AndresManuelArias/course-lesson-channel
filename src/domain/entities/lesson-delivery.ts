/**
 * Delivery status for a lesson sent to a user.
 *
 * Confirmed by pseudocode/HU: SENT, DELIVERED.
 * PENDING is an in-flight claim state used to prevent double-send races: a worker
 * atomically claims the idempotency key before calling WhatsApp, then transitions to
 * SENT or FAILED. Adapters must enforce the claim atomically (F2 DB constraint/tx).
 * FAILED is included as a forward-compatible option (see plan F2/F3 retry policy)
 * so adapters can record send failures without overloading SENT. It is NOT treated
 * as "delivered" by idempotency rules.
 */
export const LessonDeliveryStatus = {
  PENDING: "PENDING",
  SENT: "SENT",
  DELIVERED: "DELIVERED",
  FAILED: "FAILED",
} as const;

export type LessonDeliveryStatus =
  (typeof LessonDeliveryStatus)[keyof typeof LessonDeliveryStatus];

/**
 * ISO calendar date (YYYY-MM-DD) representing the local scheduled day of a delivery.
 * Kept as a string to avoid timezone/time-of-day ambiguity in the domain.
 */
export type ScheduledDate = string;

export const LessonDeliveryReadSource = {
  RECEIPT: "RECEIPT",
  USER_REPLY: "USER_REPLY",
  SIMULATOR: "SIMULATOR",
  ADMIN_MANUAL: "ADMIN_MANUAL",
  SEND_AND_COMPLETE: "SEND_AND_COMPLETE",
} as const;

export type LessonDeliveryReadSource =
  (typeof LessonDeliveryReadSource)[keyof typeof LessonDeliveryReadSource];

/**
 * Domain entity: LessonDelivery (registro de envío/lectura de una lección).
 * Mirrors `lesson_deliveries` in doc/data_base/data_base.md.
 *
 * Notes:
 * - Uniqueness/idempotency key (per plan): (enrollment_id, lesson_id, scheduled_for_date).
 * - `viewed_at` is null until the user reads the lesson; setting it is the read-gate signal.
 * - `provider_message_id`/`error_message` are provider-facing metadata.
 * - `read_source`/`read_note` capture how/why a read was recorded (receipt, reply, manual, etc.).
 */
export interface LessonDelivery {
  id: string;
  user_id: string;
  enrollment_id: string;
  lesson_id: string;
  scheduled_for_date: ScheduledDate;
  status: LessonDeliveryStatus;
  sent_at: Date | null;
  viewed_at: Date | null;
  read_source: LessonDeliveryReadSource | string | null;
  read_note: string | null;
  provider_message_id: string | null;
  error_message: string | null;
  created_at: Date;
}
