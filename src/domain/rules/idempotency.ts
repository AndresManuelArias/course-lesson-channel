import { LessonDeliveryStatus } from "../entities";
import type { LessonDelivery } from "../entities";

/**
 * A delivery counts as "already successfully sent" for cron idempotency when its
 * status is SENT or DELIVERED. FAILED is intentionally NOT considered successful:
 * it represents a failed attempt and must not block a retry (plan open decision),
 * while still preventing duplicate successful sends (HU-08).
 */
export function isSuccessfulDeliveryStatus(
  status: LessonDeliveryStatus,
): boolean {
  return (
    status === LessonDeliveryStatus.SENT ||
    status === LessonDeliveryStatus.DELIVERED
  );
}

/**
 * Cron/send idempotency rule (HU-08 / pseudocode step 3).
 *
 * Skip when a delivery already exists for the same (enrollment, lesson, scheduled day)
 * with status SENT or DELIVERED. The uniqueness key is enforced by persistence (F2);
 * this rule expresses the business decision.
 *
 * @param existingDelivery - the delivery found for the idempotency key, or null if none.
 */
export function shouldSkipDuplicateSend(
  existingDelivery: Pick<LessonDelivery, "status"> | null,
): boolean {
  return (
    existingDelivery !== null &&
    isSuccessfulDeliveryStatus(existingDelivery.status)
  );
}

export interface MarkDeliveryReadResult {
  /** The viewed_at value to persist (existing value when already read). */
  viewed_at: Date;
  /** True only when this call records the read for the first time. */
  changed: boolean;
}

/**
 * Read-event idempotency rule (HU-10 / pseudocode "evento de lectura" step 1).
 *
 * Sets `viewed_at` only when it was null. Pure: receives `now` instead of reading
 * the clock so callers can test deterministically.
 */
export function markDeliveryRead(
  currentViewedAt: Date | null,
  now: Date,
): MarkDeliveryReadResult {
  if (currentViewedAt !== null) {
    return { viewed_at: currentViewedAt, changed: false };
  }

  return { viewed_at: now, changed: true };
}
