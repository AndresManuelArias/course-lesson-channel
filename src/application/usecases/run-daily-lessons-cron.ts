import { LessonDeliveryStatus } from "@/domain/entities";
import type {
  Enrollment,
  Lesson,
  ScheduledDate,
} from "@/domain/entities";
import {
  completeEnrollment,
  getTargetOrder,
  isEnrollmentActive,
  isReadGateSatisfied,
  shouldCompleteForMissingLesson,
  shouldSkipDuplicateSend,
} from "@/domain/rules";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
  WhatsAppPort,
} from "@/application/ports/out";

export interface RunDailyLessonsCronInput {
  /**
   * The scheduled local day (YYYY-MM-DD) this cron run is for.
   * Used as the idempotency key component (enrollment + lesson + scheduled day).
   * The caller (cron handler/scheduler) is responsible for computing the correct
   * local date for "today" per user/course timezone and send window.
   */
  scheduledForDate: ScheduledDate;
}

export type RunDailyLessonsCronOutcome =
  | "SENT"
  | "SKIPPED_ALREADY_SENT"
  | "SKIPPED_IN_FLIGHT"
  | "SKIPPED_READ_GATE"
  | "SKIPPED_MISSING_USER"
  | "SKIPPED_USER_NOT_ELIGIBLE"
  | "SKIPPED_INACTIVE"
  | "COMPLETED_NO_LESSON"
  | "FAILED_SEND";

export interface RunDailyLessonsCronItemResult {
  enrollmentId: string;
  userId: string;
  courseId: string;
  outcome: RunDailyLessonsCronOutcome;
  lessonId?: string;
  deliveryId?: string;
  errorMessage?: string;
}

export interface RunDailyLessonsCronResult {
  scheduledForDate: ScheduledDate;
  processed: number;
  sent: number;
  skipped: number;
  completed: number;
  failed: number;
  results: RunDailyLessonsCronItemResult[];
}

/**
 * Daily cron use case (HU-05..08, pseudocode "PARA CADA inscripción activa...").
 *
 * Eligibility: processes enrollments returned by `listActive()` and defends with
 * the domain active rule. Timezone/send_time_local "eligible today" windowing is
 * an application/infrastructure concern handled by the scheduler/handler that
 * selects when to invoke this use case and which scheduledForDate to pass.
 *
 * Idempotency: safe to retry/rerun for the same scheduledForDate. The delivery is
 * atomically claimed (PENDING) before the WhatsApp send via the repository port so
 * concurrent/retried cron runs cannot double-send (HU-08). Duplicate successful
 * sends (SENT/DELIVERED) are skipped; a previous FAILED attempt is reclaimed.
 *
 * Progression (HU-05/06/07): on successful send the enrollment pointer advances to
 * targetOrder + 1. If a previous run crashed after recording SENT but before
 * advancing the pointer, the next run self-heals the pointer without sending again.
 */
export class RunDailyLessonsCronUseCase
  implements UseCase<RunDailyLessonsCronInput, RunDailyLessonsCronResult>
{
  constructor(
    private readonly enrollments: EnrollmentRepositoryPort,
    private readonly lessons: LessonRepositoryPort,
    private readonly deliveries: LessonDeliveryRepositoryPort,
    private readonly users: UserRepositoryPort,
    private readonly whatsapp: WhatsAppPort,
    private readonly clock: ClockPort,
    private readonly ids: IdGeneratorPort,
  ) {}

  async execute(
    input: RunDailyLessonsCronInput,
  ): Promise<RunDailyLessonsCronResult> {
    const enrollments = await this.enrollments.listActive();

    const result: RunDailyLessonsCronResult = {
      scheduledForDate: input.scheduledForDate,
      processed: 0,
      sent: 0,
      skipped: 0,
      completed: 0,
      failed: 0,
      results: [],
    };

    for (const enrollment of enrollments) {
      result.processed += 1;
      const item = await this.processEnrollment(
        enrollment,
        input.scheduledForDate,
      );
      result.results.push(item);

      switch (item.outcome) {
        case "SENT":
          result.sent += 1;
          break;
        case "COMPLETED_NO_LESSON":
          result.completed += 1;
          break;
        case "FAILED_SEND":
          result.failed += 1;
          break;
        default:
          result.skipped += 1;
          break;
      }
    }

    return result;
  }

  private async processEnrollment(
    enrollment: Enrollment,
    scheduledForDate: ScheduledDate,
  ): Promise<RunDailyLessonsCronItemResult> {
    const base = {
      enrollmentId: enrollment.id,
      userId: enrollment.user_id,
      courseId: enrollment.course_id,
    };

    if (!isEnrollmentActive(enrollment)) {
      return { ...base, outcome: "SKIPPED_INACTIVE" };
    }

    const targetOrder = getTargetOrder(enrollment);

    // Step 1: obtain target lesson. If missing => complete enrollment.
    const targetLesson = await this.lessons.findByCourseAndOrder(
      enrollment.course_id,
      targetOrder,
    );

    if (shouldCompleteForMissingLesson(targetLesson)) {
      await this.enrollments.update(enrollment.id, {
        status: completeEnrollment(enrollment).status,
      });
      return { ...base, outcome: "COMPLETED_NO_LESSON" };
    }

    const lesson = targetLesson as Lesson;

    // Step 2: read-gate - if target_order > 1, previous lesson must be read.
    if (targetOrder > 1) {
      const previousLesson = await this.lessons.findByCourseAndOrder(
        enrollment.course_id,
        targetOrder - 1,
      );

      const previousDelivery = previousLesson
        ? await this.deliveries.findByEnrollmentAndLesson(
            enrollment.id,
            previousLesson.id,
          )
        : null;

      if (!isReadGateSatisfied(targetOrder, previousDelivery)) {
        return {
          ...base,
          outcome: "SKIPPED_READ_GATE",
          lessonId: lesson.id,
        };
      }
    }

    // Load user before claiming so a missing user does not leave a stuck PENDING claim.
    const user = await this.users.findById(enrollment.user_id);
    if (!user) {
      return { ...base, outcome: "SKIPPED_MISSING_USER", lessonId: lesson.id };
    }

    // User eligibility guard (operational safety): do not send to inactive/opted-out users.
    // Timezone/send_time_local "eligible today" window is delegated to the scheduler/handler
    // that selects when to invoke this use case and which scheduledForDate to pass.
    if (!user.is_active || !user.opted_in) {
      return {
        ...base,
        outcome: "SKIPPED_USER_NOT_ELIGIBLE",
        lessonId: lesson.id,
      };
    }

    // Step 3: atomically claim idempotency key before sending (HU-08 race mitigation).
    const now = this.clock.now();
    const claim = await this.deliveries.claimForSend({
      id: this.ids.generate(),
      user_id: enrollment.user_id,
      enrollment_id: enrollment.id,
      lesson_id: lesson.id,
      scheduled_for_date: scheduledForDate,
      created_at: now,
    });

    if (!claim.claimed) {
      if (shouldSkipDuplicateSend(claim.delivery)) {
        // Self-heal: delivery was sent but pointer was not advanced (crash/partial failure).
        await this.healEnrollmentPointerIfStale(
          enrollment,
          targetOrder,
          claim.delivery.sent_at ?? now,
        );
        return {
          ...base,
          outcome: "SKIPPED_ALREADY_SENT",
          lessonId: lesson.id,
          deliveryId: claim.delivery.id,
        };
      }

      // PENDING (in-flight by another worker) or unexpected non-claimable state: skip safely.
      return {
        ...base,
        outcome: "SKIPPED_IN_FLIGHT",
        lessonId: lesson.id,
        deliveryId: claim.delivery.id,
      };
    }

    // Step 4: send via WhatsApp (only claim owner reaches this point).
    try {
      const sendResult = await this.whatsapp.sendLessonMessage({
        toPhone: user.whatsapp_phone,
        lessonTitle: lesson.title,
        contentType: lesson.content_type,
        mediaUrl: lesson.media_url,
        externalUrl: lesson.external_url,
        caption: lesson.caption,
      });

      const sentAt = this.clock.now();
      const updatedDelivery = await this.deliveries.update(claim.delivery.id, {
        status: LessonDeliveryStatus.SENT,
        sent_at: sentAt,
        provider_message_id: sendResult.providerMessageId,
        error_message: null,
      });

      // Advance pointer after a successful send (HU-05/06/07). Pointer moves to next lesson.
      await this.enrollments.update(enrollment.id, {
        last_sent_at: sentAt,
        current_order_index: targetOrder + 1,
      });

      return {
        ...base,
        outcome: "SENT",
        lessonId: lesson.id,
        deliveryId: (updatedDelivery ?? claim.delivery).id,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      const failedDelivery = await this.deliveries.update(claim.delivery.id, {
        status: LessonDeliveryStatus.FAILED,
        sent_at: null,
        provider_message_id: null,
        error_message: errorMessage,
      });

      return {
        ...base,
        outcome: "FAILED_SEND",
        lessonId: lesson.id,
        deliveryId: (failedDelivery ?? claim.delivery).id,
        errorMessage,
      };
    }
  }

  private async healEnrollmentPointerIfStale(
    enrollment: Enrollment,
    targetOrder: number,
    sentAt: Date,
  ): Promise<void> {
    if (enrollment.current_order_index !== targetOrder) return;

    await this.enrollments.update(enrollment.id, {
      current_order_index: targetOrder + 1,
      last_sent_at: enrollment.last_sent_at ?? sentAt,
    });
  }
}
