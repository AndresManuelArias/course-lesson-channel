import type { Lesson, LessonContentType } from "@/domain/entities";

export interface CreateLessonRecord {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  content_type: LessonContentType;
  media_url: string | null;
  external_url: string | null;
  caption: string | null;
  created_at: Date;
}

export interface UpdateLessonRecord {
  order_index?: number;
  title?: string;
  content_type?: LessonContentType;
  media_url?: string | null;
  external_url?: string | null;
  caption?: string | null;
}

/**
 * Out port: persistence for Lesson.
 */
export interface LessonRepositoryPort {
  findById(id: string): Promise<Lesson | null>;
  listByCourseId(courseId: string): Promise<Lesson[]>;
  findByCourseAndOrder(
    courseId: string,
    orderIndex: number,
  ): Promise<Lesson | null>;
  countByCourseId(courseId: string): Promise<number>;
  /**
   * Returns the maximum order_index for the course, or null when the course has no lessons.
   * Used for gap-safe "last lesson" detection (HU-07).
   */
  findMaxOrderIndexByCourseId(courseId: string): Promise<number | null>;
  create(record: CreateLessonRecord): Promise<Lesson>;
  update(id: string, patch: UpdateLessonRecord): Promise<Lesson | null>;
  delete(id: string): Promise<boolean>;
}
