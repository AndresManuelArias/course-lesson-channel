import type { PrismaClient } from "@prisma/client";
import type { Lesson, LessonContentType } from "@/domain/entities";
import type {
  CreateLessonRecord,
  LessonRepositoryPort,
  UpdateLessonRecord,
} from "@/application/ports/out";
import { isRecordNotFoundError } from "./prisma-errors";

function toDomain(record: {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  content_type: string;
  media_url: string | null;
  external_url: string | null;
  caption: string | null;
  created_at: Date;
}): Lesson {
  return {
    id: record.id,
    course_id: record.course_id,
    order_index: record.order_index,
    title: record.title,
    content_type: record.content_type as LessonContentType,
    media_url: record.media_url,
    external_url: record.external_url,
    caption: record.caption,
    created_at: record.created_at,
  };
}

export class PrismaLessonRepository implements LessonRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Lesson | null> {
    const row = await this.prisma.lesson.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async listByCourseId(courseId: string): Promise<Lesson[]> {
    const rows = await this.prisma.lesson.findMany({
      where: { course_id: courseId },
      orderBy: { order_index: "asc" },
    });
    return rows.map(toDomain);
  }

  async findByCourseAndOrder(
    courseId: string,
    orderIndex: number,
  ): Promise<Lesson | null> {
    const row = await this.prisma.lesson.findUnique({
      where: {
        course_id_order_index: {
          course_id: courseId,
          order_index: orderIndex,
        },
      },
    });
    return row ? toDomain(row) : null;
  }

  async countByCourseId(courseId: string): Promise<number> {
    return this.prisma.lesson.count({ where: { course_id: courseId } });
  }

  async findMaxOrderIndexByCourseId(courseId: string): Promise<number | null> {
    const result = await this.prisma.lesson.aggregate({
      where: { course_id: courseId },
      _max: { order_index: true },
    });
    return result._max.order_index ?? null;
  }

  async create(record: CreateLessonRecord): Promise<Lesson> {
    const row = await this.prisma.lesson.create({
      data: {
        id: record.id,
        course_id: record.course_id,
        order_index: record.order_index,
        title: record.title,
        content_type: record.content_type,
        media_url: record.media_url,
        external_url: record.external_url,
        caption: record.caption,
        created_at: record.created_at,
      },
    });
    return toDomain(row);
  }

  async update(id: string, patch: UpdateLessonRecord): Promise<Lesson | null> {
    try {
      const row = await this.prisma.lesson.update({
        where: { id },
        data: {
          ...(patch.order_index !== undefined
            ? { order_index: patch.order_index }
            : {}),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.content_type !== undefined
            ? { content_type: patch.content_type }
            : {}),
          ...(patch.media_url !== undefined ? { media_url: patch.media_url } : {}),
          ...(patch.external_url !== undefined
            ? { external_url: patch.external_url }
            : {}),
          ...(patch.caption !== undefined ? { caption: patch.caption } : {}),
        },
      });
      return toDomain(row);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.prisma.lesson.delete({ where: { id } });
      return true;
    } catch (error) {
      if (isRecordNotFoundError(error)) return false;
      throw error;
    }
  }
}
