import { EnrollmentStatus } from "../entities";
import type { Enrollment } from "../entities";

/**
 * Minimal eligibility rule for the daily cron.
 * Pseudocode: "PARA CADA inscripción activa (enrollment) elegible hoy..."
 *
 * "Eligible today" (timezone/send_time_local window) is an application/infrastructure
 * concern (depends on clock + timezone). This rule keeps the pure domain part explicit:
 * only ACTIVE enrollments can receive deliveries.
 */
export function isEnrollmentActive(
  enrollment: Pick<Enrollment, "status">,
): boolean {
  return enrollment.status === EnrollmentStatus.ACTIVE;
}

/**
 * Target lesson order for the daily cron.
 * Pseudocode: "target_order = enrollment.current_order_index".
 */
export function getTargetOrder(
  enrollment: Pick<Enrollment, "current_order_index">,
): number {
  return enrollment.current_order_index;
}
