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
import { getLocalDateTimeParts, isValidTimeZone } from "@/domain/rules/scheduling-time";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  CourseRepositoryPort,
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
   * Required for manual runs. When `dueNow` is true, it is computed per enrollment
   * from the user's timezone.
   */
  scheduledForDate?: ScheduledDate;
  /**
   * When true, process only enrollments whose course.send_time_local matches the
   * current local HH:mm in the user's timezone (minute precision).
   */
  dueNow?: boolean;
  /**
   * When true (with dueNow), also process enrollments whose local send time has already passed
   * today but the lesson has not been sent (catch-up).
   */
  catchUp?: boolean;
  /** Optional: process only this enrollment. */
  onlyEnrollmentId?: string;
}

export type RunDailyLessonsCronOutcome =
  | "SENT"
  | "SKIPPED_ALREADY_SENT"
  | "SKIPPED_ALREADY_SENT_TODAY"
  | "SKIPPED_IN_FLIGHT"
  | "SKIPPED_READ_GATE"
  | "SKIPPED_MISSING_USER"
  | "SKIPPED_USER_NOT_ELIGIBLE"
  | "SKIPPED_INACTIVE"
  | "SKIPPED_NOT_DUE"
  | "SKIPPED_MISSING_COURSE"
  | "SKIPPED_INVALID_TIMEZONE"
  | "COMPLETED_NO_LESSON"
  | "FAILED_SEND";

export interface RunDailyLessonsCronItemResult {
  enrollmentId: string;
  userId: string;
  courseId: string;
  outcome: RunDailyLessonsCronOutcome;
  lessonId?: string;
  deliveryId?: string;
  scheduledForDate?: ScheduledDate;
  errorMessage?: string;
}

export interface RunDailyLessonsCronResult {
  scheduledForDate: ScheduledDate | "DUE_NOW";
  processed: number;
  sent: number;
  skipped: number;
  completed: number;
  failed: number;
  results: RunDailyLessonsCronItemResult[];
}

/**
 * Daily cron use case (HU-05..08).
 *
 * - Manual/global mode: pass scheduledForDate (YYYY-MM-DD).
 * - Due-now mode (minute scheduler): pass dueNow=true; the use case computes the
 *   local date/time per enrollment (user.timezone + course.send_time_local) and
 *   only processes enrollments due at the current minute.
 *
 * Idempotency: safe to retry/rerun for the same scheduledForDate. The delivery is
 * atomically claimed (PENDING) before the WhatsApp send via the repository port so
 * concurrent/retried cron runs cannot double-send (HU-08).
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
    private readonly courses?: CourseRepositoryPort,
  ) {}

  async execute(
    input: RunDailyLessonsCronInput,
  ): Promise<RunDailyLessonsCronResult> {
    const now = this.clock.now();
    const dueNow = input.dueNow === true;
    const catchUp = input.catchUp === true;
    if (!dueNow && !input.scheduledForDate) {
      throw new Error("scheduledForDate is required when dueNow is false");
    }

    let enrollments = await this.enrollments.listActive();
    if (input.onlyEnrollmentId) {
      enrollments = enrollments.filter((e) => e.id === input.onlyEnrollmentId);
    }

    console.info("[cron] run started", {
      scheduledForDate: input.scheduledForDate ?? "DUE_NOW",
      dueNow,
      activeEnrollments: enrollments.length,
      onlyEnrollmentId: input.onlyEnrollmentId ?? null,
      now: now.toISOString(),
    });

    const result: RunDailyLessonsCronResult = {
      scheduledForDate: input.scheduledForDate ?? "DUE_NOW",
      processed: 0,
      sent: 0,
      skipped: 0,
      completed: 0,
      failed: 0,
      results: [],
    };

    for (const enrollment of enrollments) {
      let scheduledForDate = input.scheduledForDate;

      if (dueNow) {
        const due = await this.resolveDueNow(enrollment, now, catchUp);
        if (!due.due) {
          // Only count/report non-due items when explicitly targeted; otherwise stay quiet.
          if (input.onlyEnrollmentId) {
            result.processed += 1;
            const item: RunDailyLessonsCronItemResult = {
              enrollmentId: enrollment.id,
              userId: enrollment.user_id,
              courseId: enrollment.course_id,
              outcome: due.outcome,
              scheduledForDate: due.scheduledForDate,
              errorMessage: due.errorMessage,
            };
            result.results.push(item);
            this.logItemOutcome(item.scheduledForDate ?? "DUE_NOW", item);
            result.skipped += 1;
          }
          continue;
        }
        scheduledForDate = due.scheduledForDate;
      }

      if (!scheduledForDate) {
        continue;
      }

      result.processed += 1;
      let item: RunDailyLessonsCronItemResult;
      try {
        item = await this.processEnrollment(enrollment, scheduledForDate);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        item = {
          enrollmentId: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          outcome: "FAILED_SEND",
          scheduledForDate,
          errorMessage,
        };
        console.error("[cron] unexpected error processing enrollment", {
          scheduledForDate,
          enrollmentId: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          errorMessage,
        });
      }

      item.scheduledForDate = item.scheduledForDate ?? scheduledForDate;
      result.results.push(item);
      this.logItemOutcome(scheduledForDate, item);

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

  private async resolveDueNow(
    enrollment: Enrollment,
    now: Date,
    catchUp: boolean,
  ): Promise<
    | { due: true; scheduledForDate: ScheduledDate }
    | {
        due: false;
        outcome:
          | "SKIPPED_NOT_DUE"
          | "SKIPPED_MISSING_USER"
          | "SKIPPED_MISSING_COURSE"
          | "SKIPPED_INVALID_TIMEZONE"
          | "SKIPPED_USER_NOT_ELIGIBLE";
        scheduledForDate?: ScheduledDate;
        errorMessage?: string;
      }
  > {
    const user = await this.users.findById(enrollment.user_id);
    if (!user) return { due: false, outcome: "SKIPPED_MISSING_USER" };
    if (!user.is_active || !user.opted_in) {
      return { due: false, outcome: "SKIPPED_USER_NOT_ELIGIBLE" };
    }

    if (!this.courses) {
      return {
        due: false,
        outcome: "SKIPPED_MISSING_COURSE",
        errorMessage: "Course repository not configured for dueNow mode",
      };
    }
    const course = await this.courses.findById(enrollment.course_id);
    if (!course) return { due: false, outcome: "SKIPPED_MISSING_COURSE" };
    if (!course.is_published) return { due: false, outcome: "SKIPPED_NOT_DUE" };

    if (!isValidTimeZone(user.timezone)) {
      return {
        due: false,
        outcome: "SKIPPED_INVALID_TIMEZONE",
        errorMessage: `Invalid timezone: ${user.timezone}`,
      };
    }

    const local = getLocalDateTimeParts(now, user.timezone);
    const isDueNow = local.time === course.send_time_local;
    const isPastDue = catchUp && local.time >= course.send_time_local;
    if (!isDueNow && !isPastDue) {
      return { due: false, outcome: "SKIPPED_NOT_DUE", scheduledForDate: local.date };
    }

    return { due: true, scheduledForDate: local.date };
  }

  private async processEnrollment(
    enrollment: Enrollment,
    scheduledForDate: ScheduledDate,
  ): Promise<RunDailyLessonsCronItemResult> {
    const base = {
      enrollmentId: enrollment.id,
      userId: enrollment.user_id,
      courseId: enrollment.course_id,
      scheduledForDate,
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
    if (!user.is_active || !user.opted_in) {
      return {
        ...base,
        outcome: "SKIPPED_USER_NOT_ELIGIBLE",
        lessonId: lesson.id,
      };
    }

    // Rule: only one lesson can be sent per enrollment per scheduled day.
    const todaysDeliveries = (await this.deliveries.listByEnrollmentId(enrollment.id)) ?? [];
    const alreadySentToday = todaysDeliveries.some(
      (d) =>
        d.scheduled_for_date === scheduledForDate &&
        d.lesson_id !== lesson.id &&
        (d.status === LessonDeliveryStatus.SENT || d.status === LessonDeliveryStatus.DELIVERED),
    );
    if (alreadySentToday) {
      return {
        ...base,
        outcome: "SKIPPED_ALREADY_SENT_TODAY",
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

    // Step 5: advance pointer only after a persisted successful send.
    await this.enrollments.update(enrollment.id, {
      current_order_index: targetOrder + 1,
      last_sent_at: sentAt,
    });

    return {
      ...base,
      outcome: "SENT",
      lessonId: lesson.id,
      deliveryId: (updatedDelivery ?? claim.delivery).id,
    };
  }

  private async healEnrollmentPointerIfStale(
    enrollment: Enrollment,
    sentOrder: number,
    sentAt: Date,
  ): Promise<void> {
    if (enrollment.current_order_index !== sentOrder) return;
    await this.enrollments.update(enrollment.id, {
      current_order_index: sentOrder + 1,
      last_sent_at: enrollment.last_sent_at ?? sentAt,
    });
  }

  private logItemOutcome(
    scheduledForDate: ScheduledDate | "DUE_NOW",
    item: RunDailyLessonsCronItemResult,
  ): void {
    const payload = {
      scheduledForDate,
      enrollmentId: item.enrollmentId,
      userId: item.userId,
      courseId: item.courseId,
      lessonId: item.lessonId,
      deliveryId: item.deliveryId,
      outcome: item.outcome,
      errorMessage: item.errorMessage,
    };

    if (item.outcome === "FAILED_SEND") {
      console.error("[cron] enrollment processing failed", payload);
      return;
    }

    if (
      item.outcome === "SENT" ||
      item.outcome === "COMPLETED_NO_LESSON" ||
      item.outcome === "SKIPPED_READ_GATE" ||
      item.outcome === "SKIPPED_ALREADY_SENT"
    ) {
      console.info("[cron] enrollment processed", payload);
      return;
    }

    console.warn("[cron] enrollment skipped", payload);
  }
}
