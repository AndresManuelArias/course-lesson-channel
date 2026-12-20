import type { Enrollment, Lesson } from "../entities";
import { EnrollmentStatus } from "../entities";

/**
 * Completion rule (pseudocode cron step 1).
 *
 * When there is no lesson for the target order, the enrollment is completed.
 * "No lesson exists" is represented by a null/undefined lesson lookup result.
 */
export function shouldCompleteForMissingLesson(
  targetLesson: Pick<Lesson, "id"> | null,
): boolean {
  return targetLesson === null;
}

/**
 * Determines whether a lesson is the last lesson of its course.
 *
 * Pure helper: the caller supplies the max order_index present in the course.
 * A lesson is last when its order_index equals that max. This is gap-safe
 * (e.g. orders 1,2,4 => order 4 is last). Returns false when there is no max.
 */
export function isLastLesson(
  orderIndex: number,
  maxOrderIndex: number | null,
): boolean {
  return maxOrderIndex !== null && maxOrderIndex > 0 && orderIndex === maxOrderIndex;
}

/**
 * Completion rule (pseudocode read-event step 2 / HU-07).
 *
 * If the read lesson is the last lesson of the course, the enrollment must be
 * marked COMPLETED.
 */
export function shouldCompleteAfterRead(
  lessonOrderIndex: number,
  maxOrderIndex: number | null,
): boolean {
  return isLastLesson(lessonOrderIndex, maxOrderIndex);
}

/**
 * Pure state transition for completing an enrollment.
 * Returns a new enrollment-shaped object; does not mutate the input.
 */
export function completeEnrollment<T extends Pick<Enrollment, "status">>(
  enrollment: T,
): Omit<T, "status"> & { status: typeof EnrollmentStatus.COMPLETED } {
  return { ...enrollment, status: EnrollmentStatus.COMPLETED };
}
