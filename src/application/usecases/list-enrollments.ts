import type { Enrollment } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { EnrollmentRepositoryPort } from "@/application/ports/out";

export interface ListEnrollmentsInput {
  userId?: string;
  courseId?: string;
}

/**
 * Admin read-only listing of enrollments for follow-up (HU-04).
 * Returns enrollment state (current_order_index, last_sent_at, status).
 */
export class ListEnrollmentsUseCase
  implements UseCase<ListEnrollmentsInput, Enrollment[]>
{
  constructor(private readonly enrollments: EnrollmentRepositoryPort) {}

  async execute(input: ListEnrollmentsInput): Promise<Enrollment[]> {
    if (input.userId) {
      return this.enrollments.listByUserId(input.userId);
    }
    if (input.courseId) {
      return this.enrollments.listByCourseId(input.courseId);
    }
    return this.enrollments.list();
  }
}
