import {
  completeEnrollment,
  markDeliveryRead,
  shouldCompleteAfterRead,
} from "@/domain/rules";
import type { Enrollment, LessonDelivery } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  EnrollmentRepositoryPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
} from "@/application/ports/out";

export interface MarkDeliveryReadInput {
  deliveryId: string;
}

export type MarkDeliveryReadOutcome =
  | "MARKED_READ"
  | "ALREADY_READ"
  | "DELIVERY_NOT_FOUND";

export interface MarkDeliveryReadResult {
  outcome: MarkDeliveryReadOutcome;
  delivery: LessonDelivery | null;
  enrollment: Enrollment | null;
  /** True when this call recorded the read for the first time. */
  changed: boolean;
  /** True when the enrollment is completed after this operation. */
  completed: boolean;
}

/**
 * Webhook/simulator read event use case (HU-07, HU-10, pseudocode "EVENTO DE LECTURA").
 *
 * 1. Sets delivery.viewed_at = now() only if it was null (idempotent).
 * 2. If the delivery's lesson is the last lesson of the course, marks the
 *    enrollment as COMPLETED.
 *
 * Idempotent: repeated read events do not overwrite viewed_at. Completion is
 * also applied defensively when the lesson is last (safe no-op if already completed).
 */
export class MarkDeliveryReadUseCase
  implements UseCase<MarkDeliveryReadInput, MarkDeliveryReadResult>
{
  constructor(
    private readonly deliveries: LessonDeliveryRepositoryPort,
    private readonly lessons: LessonRepositoryPort,
    private readonly enrollments: EnrollmentRepositoryPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: MarkDeliveryReadInput): Promise<MarkDeliveryReadResult> {
    const delivery = await this.deliveries.findById(input.deliveryId);
    if (!delivery) {
      return {
        outcome: "DELIVERY_NOT_FOUND",
        delivery: null,
        enrollment: null,
        changed: false,
        completed: false,
      };
    }

    const now = this.clock.now();
    const readResult = markDeliveryRead(delivery.viewed_at, now);

    let currentDelivery: LessonDelivery = delivery;
    if (readResult.changed) {
      const updated = await this.deliveries.update(delivery.id, {
        viewed_at: readResult.viewed_at,
      });
      currentDelivery = updated ?? {
        ...delivery,
        viewed_at: readResult.viewed_at,
      };
    }

    // Step 2: if this is the last lesson of the course, complete enrollment.
    const lesson = await this.lessons.findById(currentDelivery.lesson_id);
    if (!lesson) {
      throw new Error(
        `Lesson not found for delivery ${currentDelivery.id}: ${currentDelivery.lesson_id}`,
      );
    }

    const totalLessons = await this.lessons.countByCourseId(lesson.course_id);
    const lastLesson = shouldCompleteAfterRead(
      lesson.order_index,
      totalLessons,
    );

    let enrollment = await this.enrollments.findById(
      currentDelivery.enrollment_id,
    );
    if (!enrollment) {
      throw new Error(
        `Enrollment not found for delivery ${currentDelivery.id}: ${currentDelivery.enrollment_id}`,
      );
    }

    let completed = false;
    if (lastLesson) {
      if (enrollment.status !== completeEnrollment(enrollment).status) {
        const updated = await this.enrollments.update(enrollment.id, {
          status: completeEnrollment(enrollment).status,
        });
        enrollment = updated ?? completeEnrollment(enrollment);
      }
      completed = true;
    }

    return {
      outcome: readResult.changed ? "MARKED_READ" : "ALREADY_READ",
      delivery: currentDelivery,
      enrollment,
      changed: readResult.changed,
      completed,
    };
  }
}
