import type {
  LessonDelivery,
  LessonDeliveryStatus,
  ScheduledDate,
} from "@/domain/entities";

export interface CreateLessonDeliveryRecord {
  id: string;
  user_id: string;
  enrollment_id: string;
  lesson_id: string;
  scheduled_for_date: ScheduledDate;
  status: LessonDeliveryStatus;
  sent_at: Date | null;
  viewed_at: Date | null;
  provider_message_id: string | null;
  error_message: string | null;
  created_at: Date;
}

export interface UpdateLessonDeliveryRecord {
  status?: LessonDeliveryStatus;
  sent_at?: Date | null;
  viewed_at?: Date | null;
  provider_message_id?: string | null;
  error_message?: string | null;
}

export interface ClaimLessonDeliveryInput {
  id: string;
  user_id: string;
  enrollment_id: string;
  lesson_id: string;
  scheduled_for_date: ScheduledDate;
  created_at: Date;
}

export interface ClaimLessonDeliveryResult {
  delivery: LessonDelivery;
  /**
   * True when this caller owns the send (created a new PENDING record or
   * atomically reclaimed a FAILED one). Only the owner must call WhatsApp.
   */
  claimed: boolean;
}

/**
 * Out port: persistence for LessonDelivery.
 */
export interface LessonDeliveryRepositoryPort {
  findById(id: string): Promise<LessonDelivery | null>;
  /** Idempotency lookup for the daily cron (enrollment + lesson + scheduled day). */
  findByEnrollmentLessonAndScheduledDate(
    enrollmentId: string,
    lessonId: string,
    scheduledForDate: ScheduledDate,
  ): Promise<LessonDelivery | null>;
  /**
   * Lookup for read-gate: delivery record for a specific enrollment+lesson.
   * Returns the most relevant record (implementation may pick latest).
   */
  findByEnrollmentAndLesson(
    enrollmentId: string,
    lessonId: string,
  ): Promise<LessonDelivery | null>;
  listByEnrollmentId(enrollmentId: string): Promise<LessonDelivery[]>;
  listByUserId(userId: string): Promise<LessonDelivery[]>;
  create(record: CreateLessonDeliveryRecord): Promise<LessonDelivery>;
  /**
   * Atomically claims the idempotency key (enrollment_id, lesson_id, scheduled_for_date)
   * before sending. Implementations MUST be atomic (DB unique key + insert/upsert/tx).
   *
   * - No existing row: create a PENDING delivery with the provided fields, return {claimed:true}.
   * - Existing FAILED: atomically reclaim as PENDING (clear sent_at/provider_message_id/error_message),
   *   return {claimed:true}.
   * - Existing PENDING/SENT/DELIVERED: return existing row, {claimed:false}.
   *
   * Prevents the check-then-send-then-create race (HU-08).
   */
  claimForSend(input: ClaimLessonDeliveryInput): Promise<ClaimLessonDeliveryResult>;
  update(
    id: string,
    patch: UpdateLessonDeliveryRecord,
  ): Promise<LessonDelivery | null>;
}
