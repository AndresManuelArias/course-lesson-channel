/**
 * Enrollment lifecycle status.
 * Pseudocode/HU: ACTIVE while in progress, COMPLETED when finished.
 */
export const EnrollmentStatus = {
  ACTIVE: "ACTIVE",
  COMPLETED: "COMPLETED",
} as const;

export type EnrollmentStatus =
  (typeof EnrollmentStatus)[keyof typeof EnrollmentStatus];

/**
 * Domain entity: Enrollment (inscripción de un usuario a un curso).
 * Mirrors `enrollments` in doc/data_base/data_base.md.
 *
 * Notes:
 * - `current_order_index` starts at 1 (HU-03) and points to the next lesson to deliver.
 * - `last_sent_at` is null until the first lesson is sent.
 */
export interface Enrollment {
  id: string;
  user_id: string;
  course_id: string;
  current_order_index: number;
  status: EnrollmentStatus;
  last_sent_at: Date | null;
  created_at: Date;
}
