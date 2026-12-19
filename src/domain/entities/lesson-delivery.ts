/**
 * Delivery status for a lesson sent to a user.
 *
 * Confirmed by pseudocode/HU: SENT, DELIVERED.
 * FAILED is included as a forward-compatible, pending-decision option (see plan F2/F3
 * open decision on retry policy) so adapters can record send failures without
 * overloading SENT. It is NOT treated as "delivered" by idempotency rules.
 */
export const LessonDeliveryStatus = {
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

/**
 * Domain entity: LessonDelivery (registro de envío/lectura de una lección).
 * Mirrors `lesson_deliveries` in doc/data_base/data_base.md.
 *
 * Notes:
 * - Uniqueness/idempotency key (per plan): (enrollment_id, lesson_id, scheduled_for_date).
 * - `viewed_at` is null until the user reads the lesson; setting it is the read-gate signal.
 * - `provider_message_id`/`error_message` are provider-facing metadata.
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
  provider_message_id: string | null;
  error_message: string | null;
  created_at: Date;
}
