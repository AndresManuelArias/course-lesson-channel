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
  update(
    id: string,
    patch: UpdateLessonDeliveryRecord,
  ): Promise<LessonDelivery | null>;
}
