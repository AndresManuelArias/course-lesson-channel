import type { Enrollment, EnrollmentStatus } from "@/domain/entities";

export interface CreateEnrollmentRecord {
  id: string;
  user_id: string;
  course_id: string;
  current_order_index: number;
  status: EnrollmentStatus;
  last_sent_at: Date | null;
  created_at: Date;
}

export interface UpdateEnrollmentRecord {
  current_order_index?: number;
  status?: EnrollmentStatus;
  last_sent_at?: Date | null;
}

/**
 * Out port: persistence for Enrollment.
 */
export interface EnrollmentRepositoryPort {
  findById(id: string): Promise<Enrollment | null>;
  findByUserAndCourse(
    userId: string,
    courseId: string,
  ): Promise<Enrollment | null>;
  list(): Promise<Enrollment[]>;
  listByUserId(userId: string): Promise<Enrollment[]>;
  listByCourseId(courseId: string): Promise<Enrollment[]>;
  /** Active enrollments eligible for cron processing. */
  listActive(): Promise<Enrollment[]>;
  create(record: CreateEnrollmentRecord): Promise<Enrollment>;
  update(id: string, patch: UpdateEnrollmentRecord): Promise<Enrollment | null>;
  deleteById(id: string): Promise<boolean>;
}
