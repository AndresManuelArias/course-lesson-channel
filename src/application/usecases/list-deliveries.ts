import type { EnrollmentStatus, LessonDelivery } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  EnrollmentRepositoryPort,
  LessonDeliveryRepositoryPort,
} from "@/application/ports/out";

export interface ListDeliveriesInput {
  enrollmentId?: string;
  userId?: string;
}

export interface DeliveryHistoryItem {
  delivery: LessonDelivery;
  enrollment_status: EnrollmentStatus;
  course_id: string;
}

/**
 * Admin delivery history/status listing (HU-04).
 * Returns deliveries with the current enrollment status for context.
 */
export class ListDeliveriesUseCase
  implements UseCase<ListDeliveriesInput, DeliveryHistoryItem[]>
{
  constructor(
    private readonly deliveries: LessonDeliveryRepositoryPort,
    private readonly enrollments: EnrollmentRepositoryPort,
  ) {}

  async execute(input: ListDeliveriesInput): Promise<DeliveryHistoryItem[]> {
    if (!input.enrollmentId && !input.userId) {
      throw new Error("Either enrollmentId or userId is required");
    }

    if (input.enrollmentId) {
      const enrollment = await this.enrollments.findById(input.enrollmentId);
      if (!enrollment) {
        throw new Error(`Enrollment not found: ${input.enrollmentId}`);
      }

      const deliveries = await this.deliveries.listByEnrollmentId(
        input.enrollmentId,
      );
      return deliveries.map((delivery) => ({
        delivery,
        enrollment_status: enrollment.status,
        course_id: enrollment.course_id,
      }));
    }

    const userId = input.userId as string;
    const enrollments = await this.enrollments.listByUserId(userId);
    const byId = new Map(enrollments.map((e) => [e.id, e]));

    const deliveries = await this.deliveries.listByUserId(userId);
    return deliveries.flatMap((delivery) => {
      const enrollment = byId.get(delivery.enrollment_id);
      if (!enrollment) {
        // Defensive: orphan delivery should not break admin listing.
        return [];
      }
      return [
        {
          delivery,
          enrollment_status: enrollment.status,
          course_id: enrollment.course_id,
        },
      ];
    });
  }
}
