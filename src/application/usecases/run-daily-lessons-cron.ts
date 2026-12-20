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
  | "SKIPPED_READ_GATE"
  | "SKIPPED_MISSING_USER"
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
 * Idempotency: safe to retry/rerun for the same scheduledForDate; duplicate
 * successful sends (SENT/DELIVERED) are skipped. A previous FAILED attempt for the
 * same key is retried (FAILED is not a successful delivery status).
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

    // Step 3: idempotency - skip if already sent/delivered for same day.
    const existingDelivery =
      await this.deliveries.findByEnrollmentLessonAndScheduledDate(
        enrollment.id,
        lesson.id,
        scheduledForDate,
      );

    if (shouldSkipDuplicateSend(existingDelivery)) {
      return {
        ...base,
        outcome: "SKIPPED_ALREADY_SENT",
        lessonId: lesson.id,
        deliveryId: existingDelivery?.id,
      };
    }

    // Step 4: send via WhatsApp.
    const user = await this.users.findById(enrollment.user_id);
    if (!user) {
      return { ...base, outcome: "SKIPPED_MISSING_USER", lessonId: lesson.id };
    }

    const now = this.clock.now();

    try {
      const sendResult = await this.whatsapp.sendLessonMessage({
        toPhone: user.whatsapp_phone,
        lessonTitle: lesson.title,
        contentType: lesson.content_type,
        mediaUrl: lesson.media_url,
        externalUrl: lesson.external_url,
        caption: lesson.caption,
      });

      const delivery = await this.upsertDelivery({
        existing: existingDelivery,
        enrollment,
        lesson,
        scheduledForDate,
        now,
        status: LessonDeliveryStatus.SENT,
        sentAt: now,
        providerMessageId: sendResult.providerMessageId,
        errorMessage: null,
      });

      await this.enrollments.update(enrollment.id, {
        last_sent_at: now,
      });

      return {
        ...base,
        outcome: "SENT",
        lessonId: lesson.id,
        deliveryId: delivery.id,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      const delivery = await this.upsertDelivery({
        existing: existingDelivery,
        enrollment,
        lesson,
        scheduledForDate,
        now,
        status: LessonDeliveryStatus.FAILED,
        sentAt: null,
        providerMessageId: null,
        errorMessage,
      });

      return {
        ...base,
        outcome: "FAILED_SEND",
        lessonId: lesson.id,
        deliveryId: delivery.id,
        errorMessage,
      };
    }
  }

  private async upsertDelivery(params: {
    existing: LessonDelivery | null;
    enrollment: Enrollment;
    lesson: Lesson;
    scheduledForDate: ScheduledDate;
    now: Date;
    status: LessonDeliveryStatus;
    sentAt: Date | null;
    providerMessageId: string | null;
    errorMessage: string | null;
  }): Promise<LessonDelivery> {
    if (params.existing) {
      const updated = await this.deliveries.update(params.existing.id, {
        status: params.status,
        sent_at: params.sentAt,
        provider_message_id: params.providerMessageId,
        error_message: params.errorMessage,
      });
      // Defensive fallback: should not happen if repo is consistent.
      return updated ?? params.existing;
    }

    return this.deliveries.create({
      id: this.ids.generate(),
      user_id: params.enrollment.user_id,
      enrollment_id: params.enrollment.id,
      lesson_id: params.lesson.id,
      scheduled_for_date: params.scheduledForDate,
      status: params.status,
      sent_at: params.sentAt,
      viewed_at: null,
      provider_message_id: params.providerMessageId,
      error_message: params.errorMessage,
      created_at: params.now,
    });
  }
}
