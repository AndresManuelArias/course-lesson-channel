import type { UseCase } from "@/application/ports/in";
import type { EnrollmentRepositoryPort } from "@/application/ports/out";

export interface UnenrollUserFromCourseInput {
  enrollmentId?: string;
  userId?: string;
  courseId?: string;
}

/**
 * Removes a user's enrollment from a course (admin action).
 * Accepts either an enrollment id or a userId+courseId pair.
 * Throws a clear error when the enrollment does not exist.
 */
export class UnenrollUserFromCourseUseCase
  implements UseCase<UnenrollUserFromCourseInput, void>
{
  constructor(private readonly enrollments: EnrollmentRepositoryPort) {}

  async execute(input: UnenrollUserFromCourseInput): Promise<void> {
    let id = input.enrollmentId?.trim();

    if (!id) {
      const userId = input.userId?.trim();
      const courseId = input.courseId?.trim();
      if (!userId || !courseId) {
        throw new Error(
          "enrollmentId or (userId and courseId) is required to unenroll",
        );
      }

      const existing = await this.enrollments.findByUserAndCourse(
        userId,
        courseId,
      );
      if (!existing) {
        throw new Error(
          `Enrollment not found for user ${userId} and course ${courseId}`,
        );
      }
      id = existing.id;
    }

    const deleted = await this.enrollments.deleteById(id);
    if (!deleted) {
      throw new Error(`Enrollment not found: ${id}`);
    }
  }
}
