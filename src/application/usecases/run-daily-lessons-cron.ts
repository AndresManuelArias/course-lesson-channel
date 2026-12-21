import { LessonDeliveryStatus } from "@/domain/entities";
import type {
  Enrollment,
  Lesson,
  LessonDelivery,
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
    console.info("[cron] run started", {
      scheduledForDate: input.scheduledForDate,
      activeEnrollments: enrollments.length,
    });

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
      let item: RunDailyLessonsCronItemResult;
      try {
        item = await this.processEnrollment(enrollment, input.scheduledForDate);
      } catch (error) {
        // Defensive: do not abort the whole run for one enrollment. No send happened
        // after a claim failure path here; duplicates remain protected by claimForSend.
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        item = {
          enrollmentId: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          outcome: "FAILED_SEND",
          errorMessage,
        };
        console.error("[cron] unexpected error processing enrollment", {
          scheduledForDate: input.scheduledForDate,
          enrollmentId: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          errorMessage,
        });
      }

      result.results.push(item);
      this.logItemOutcome(input.scheduledForDate, item);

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

    console.info("[cron] run finished", {
      scheduledForDate: result.scheduledForDate,
      processed: result.processed,
      sent: result.sent,
      skipped: result.skipped,
      completed: result.completed,
      failed: result.failed,
    });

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
    let sendResult: { providerMessageId: string };
    try {
      sendResult = await this.whatsapp.sendLessonMessage({
        toPhone: user.whatsapp_phone,
        lessonTitle: lesson.title,
        contentType: lesson.content_type,
        mediaUrl: lesson.media_url,
        externalUrl: lesson.external_url,
        caption: lesson.caption,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Send failed before a confirmed delivery: mark FAILED so the claim becomes retryable.
      // No duplicate was sent because the provider call failed.
      try {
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
      } catch (markFailedError) {
        const markFailedMessage =
          markFailedError instanceof Error
            ? markFailedError.message
            : String(markFailedError);
        console.error(
          "[cron] send failed and delivery could not be marked FAILED; claim may remain PENDING (manual review required, no duplicate send)",
          {
            scheduledForDate,
            enrollmentId: enrollment.id,
            lessonId: lesson.id,
            deliveryId: claim.delivery.id,
            sendError: errorMessage,
            markFailedError: markFailedMessage,
          },
        );
        throw markFailedError;
      }
    }

    // Provider accepted the send. Persist SENT before/with pointer advance.
    // IMPORTANT: do NOT mark FAILED after this point; that would risk duplicate sends.
    const sentAt = this.clock.now();
    let updatedDelivery: LessonDelivery | null;
    try {
      updatedDelivery = await this.deliveries.update(claim.delivery.id, {
        status: LessonDeliveryStatus.SENT,
        sent_at: sentAt,
        provider_message_id: sendResult.providerMessageId,
        error_message: null,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      // Critical: provider send likely succeeded but we could not persist SENT.
      // Leave claim as-is to avoid duplicate resend.
      console.error(
        "[cron] send succeeded but delivery could not be marked SENT; leaving claim unchanged to avoid duplicate send (manual review required)",
        {
          scheduledForDate,
          enrollmentId: enrollment.id,
          lessonId: lesson.id,
          deliveryId: claim.delivery.id,
          providerMessageId: sendResult.providerMessageId,
          errorMessage,
        },
      );
      throw error;
    }

    try {
      // Advance pointer after a successful send (HU-05/06/07). Pointer moves to next lesson.
      await this.enrollments.update(enrollment.id, {
        last_sent_at: sentAt,
        current_order_index: targetOrder + 1,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      // Delivery is already SENT; next run will self-heal the pointer via SKIPPED_ALREADY_SENT.
      console.error(
        "[cron] delivery marked SENT but enrollment pointer update failed; next run will self-heal pointer",
        {
          scheduledForDate,
          enrollmentId: enrollment.id,
          lessonId: lesson.id,
          deliveryId: (updatedDelivery ?? claim.delivery).id,
          providerMessageId: sendResult.providerMessageId,
          errorMessage,
        },
      );
      return {
        ...base,
        outcome: "SENT",
        lessonId: lesson.id,
        deliveryId: (updatedDelivery ?? claim.delivery).id,
      };
    }

    return {
      ...base,
      outcome: "SENT",
      lessonId: lesson.id,
      deliveryId: (updatedDelivery ?? claim.delivery).id,
    };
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
    console.info("[cron] self-healed stale enrollment pointer", {
      enrollmentId: enrollment.id,
      courseId: enrollment.course_id,
      fromOrder: targetOrder,
      toOrder: targetOrder + 1,
    });
  }

  private logItemOutcome(
    scheduledForDate: ScheduledDate,
    item: RunDailyLessonsCronItemResult,
  ): void {
    const payload = {
      scheduledForDate,
      enrollmentId: item.enrollmentId,
      userId: item.userId,
      courseId: item.courseId,
      lessonId: item.lessonId ?? null,
      deliveryId: item.deliveryId ?? null,
      outcome: item.outcome,
    };

    if (item.outcome === "FAILED_SEND") {
      console.error("[cron] delivery failed (retryable on next run)", {
        ...payload,
        errorMessage: item.errorMessage ?? "unknown error",
      });
      return;
    }

    if (item.outcome === "SENT") {
      console.info("[cron] delivery sent", payload);
      return;
    }

    // Skips/completions are expected idempotent outcomes; keep them visible for traceability.
    console.info("[cron] enrollment skipped/no-op", payload);
  }
}
