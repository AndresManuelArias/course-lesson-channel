import type { Course } from "@/domain/entities";

export interface CreateCourseRecord {
  id: string;
  title: string;
  description: string;
  send_time_local: string;
  is_published: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface UpdateCourseRecord {
  title?: string;
  description?: string;
  send_time_local?: string;
  is_published?: boolean;
  updated_at: Date;
}

/**
 * Out port: persistence for Course aggregate.
 */
export interface CourseRepositoryPort {
  findById(id: string): Promise<Course | null>;
  list(): Promise<Course[]>;
  create(record: CreateCourseRecord): Promise<Course>;
  update(id: string, patch: UpdateCourseRecord): Promise<Course | null>;
  deleteById(id: string): Promise<boolean>;
}
