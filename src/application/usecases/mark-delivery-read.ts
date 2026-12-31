import { completeEnrollment, shouldCompleteAfterRead } from "@/domain/rules";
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
  readSource?: string | null;
  readNote?: string | null;
}

export type MarkDeliveryReadOutcome =
  | "MARKED_READ"
  | "ALREADY_READ"
  | "DELIVERY_NOT_FOUND";

export interface MarkDeliveryReadUseCaseResult {
  outcome: MarkDeliveryReadOutcome;
  delivery: LessonDelivery | null;
  enrollment: Enrollment | null;
  /** True when this call recorded the read for the first time. */
  changed: boolean;
  /** True when the enrollment is completed after this operation (final state). */
  completed: boolean;
  /** True only when this call transitioned the enrollment to COMPLETED. */
  transitionedToCompleted: boolean;
}

/**
 * Webhook/simulator read event use case (HU-07, HU-10, pseudocode "EVENTO DE LECTURA").
 *
 * 1. Atomically marks delivery.viewed_at = now() only if it was null (idempotent).
 * 2. If the delivery's lesson is the last lesson of the course, marks the
 *    enrollment as COMPLETED.
 *
 * Idempotency/race safety: the viewed_at write is delegated to a single atomic
 * repository operation (markViewedIfNull) so concurrent read events cannot
 * overwrite each other's timestamp. DB-level atomicity is provided by the F2 adapter.
 *
 * Completion is gap-safe: "last lesson" is determined by max(order_index) for the course.
 */
export class MarkDeliveryReadUseCase
  implements
    UseCase<MarkDeliveryReadInput, MarkDeliveryReadUseCaseResult>
{
  constructor(
    private readonly deliveries: LessonDeliveryRepositoryPort,
    private readonly lessons: LessonRepositoryPort,
    private readonly enrollments: EnrollmentRepositoryPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    input: MarkDeliveryReadInput,
  ): Promise<MarkDeliveryReadUseCaseResult> {
    const now = this.clock.now();
    // Atomic contract: repo sets viewed_at only when null (no read-then-write race in use case).
    const readResult = await this.deliveries.markViewedIfNull(
      input.deliveryId,
      now,
      { readSource: input.readSource ?? null, readNote: input.readNote ?? null },
    );

    if (readResult.outcome === "NOT_FOUND") {
      return {
        outcome: "DELIVERY_NOT_FOUND",
        delivery: null,
        enrollment: null,
        changed: false,
        completed: false,
        transitionedToCompleted: false,
      };
    }

    let currentDelivery = readResult.delivery;
    const changed = readResult.outcome === "UPDATED";

    // If already viewed but missing read source metadata, backfill metadata only.
    if (!changed && input.readSource && !currentDelivery.read_source) {
      const updated = await this.deliveries.update(currentDelivery.id, {
        read_source: input.readSource,
        ...(input.readNote !== undefined ? { read_note: input.readNote ?? null } : {}),
      });
      if (updated) currentDelivery = updated;
    }

    // Step 2: if this is the last lesson of the course, complete enrollment.
    const lesson = await this.lessons.findById(currentDelivery.lesson_id);
    if (!lesson) {
      throw new Error(
        `Lesson not found for delivery ${currentDelivery.id}: ${currentDelivery.lesson_id}`,
      );
    }

    const maxOrderIndex = await this.lessons.findMaxOrderIndexByCourseId(
      lesson.course_id,
    );
    const lastLesson = shouldCompleteAfterRead(
      lesson.order_index,
      maxOrderIndex,
    );

    let enrollment = await this.enrollments.findById(
      currentDelivery.enrollment_id,
    );
    if (!enrollment) {
      throw new Error(
        `Enrollment not found for delivery ${currentDelivery.id}: ${currentDelivery.enrollment_id}`,
      );
    }

    let transitionedToCompleted = false;
    if (lastLesson) {
      if (enrollment.status !== completeEnrollment(enrollment).status) {
        const updated = await this.enrollments.update(enrollment.id, {
          status: completeEnrollment(enrollment).status,
        });
        enrollment = updated ?? completeEnrollment(enrollment);
        transitionedToCompleted = true;
      }
    }

    const completed =
      enrollment.status === completeEnrollment(enrollment).status;

    return {
      outcome: changed ? "MARKED_READ" : "ALREADY_READ",
      delivery: currentDelivery,
      enrollment,
      changed,
      completed,
      transitionedToCompleted,
    };
  }
}
