import type { LessonDelivery } from "../entities";

/**
 * Read-gate rule (HU-06 / pseudocode step 2).
 *
 * For target_order > 1, the previous lesson delivery must exist AND have
 * `viewed_at` not null. Otherwise the next lesson must NOT be sent.
 * For target_order <= 1 there is no previous lesson to gate on.
 *
 * Pure: accepts the previous delivery (or null when missing) as data.
 */
export function isReadGateSatisfied(
  targetOrder: number,
  previousDelivery: Pick<LessonDelivery, "viewed_at"> | null,
): boolean {
  if (targetOrder <= 1) {
    return true;
  }

  return previousDelivery !== null && previousDelivery.viewed_at !== null;
}
