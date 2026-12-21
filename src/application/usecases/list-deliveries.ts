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
  enrollment_id: string;
  enrollment_status: EnrollmentStatus;
  course_id: string;
  current_order_index: number;
  last_sent_at: Date | null;
}

/**
 * Admin delivery history/status listing (HU-04).
 * Returns deliveries with enrollment context for follow-up.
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
        enrollment_id: enrollment.id,
        enrollment_status: enrollment.status,
        course_id: enrollment.course_id,
        current_order_index: enrollment.current_order_index,
        last_sent_at: enrollment.last_sent_at,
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
          enrollment_id: enrollment.id,
          enrollment_status: enrollment.status,
          course_id: enrollment.course_id,
          current_order_index: enrollment.current_order_index,
          last_sent_at: enrollment.last_sent_at,
        },
      ];
    });
  }
}
