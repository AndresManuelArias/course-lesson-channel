/**
 * Domain entity: Course.
 * Mirrors `courses` in doc/data_base/data_base.md.
 */
export interface Course {
  id: string;
  title: string;
  description: string;
  /** Local send time in HH:mm (24h) format, interpreted with the recipient timezone. */
  send_time_local: string;
  is_published: boolean;
  created_at: Date;
  updated_at: Date;
}
