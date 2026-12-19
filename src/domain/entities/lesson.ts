/**
 * Lesson content type. HU-02: audio, video o enlace.
 */
export const LessonContentType = {
  AUDIO: "audio",
  VIDEO: "video",
  LINK: "link",
} as const;

export type LessonContentType =
  (typeof LessonContentType)[keyof typeof LessonContentType];

/**
 * Domain entity: Lesson (lección diaria secuencial dentro de un curso).
 * Mirrors `lessons` in doc/data_base/data_base.md.
 *
 * Notes:
 * - `order_index` is the 1-based position within the course and is unique per course.
 * - `media_url`/`external_url`/`caption` are nullable in the data model; which one is
 *   required depends on content_type (a business rule deferred to F1.5/use cases).
 */
export interface Lesson {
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
