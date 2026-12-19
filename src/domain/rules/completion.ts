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
 * Pure helper: the caller supplies the total number of lessons in the course
 * (or the max order_index count). A lesson is last when its 1-based order_index
 * equals the total lesson count. Returns false for invalid totals.
 */
export function isLastLesson(orderIndex: number, totalLessons: number): boolean {
  return totalLessons > 0 && orderIndex === totalLessons;
}

/**
 * Completion rule (pseudocode read-event step 2 / HU-07).
 *
 * If the read lesson is the last lesson of the course, the enrollment must be
 * marked COMPLETED.
 */
export function shouldCompleteAfterRead(
  lessonOrderIndex: number,
  totalLessons: number,
): boolean {
  return isLastLesson(lessonOrderIndex, totalLessons);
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
