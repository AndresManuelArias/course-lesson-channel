import type { PrismaClient } from "@prisma/client";
import type { Course } from "@/domain/entities";
import type {
  CourseRepositoryPort,
  CreateCourseRecord,
  UpdateCourseRecord,
} from "@/application/ports/out";
import { isRecordNotFoundError } from "./prisma-errors";

function toDomain(record: {
  id: string;
  title: string;
  description: string;
  send_time_local: string;
  is_published: boolean;
  created_at: Date;
  updated_at: Date;
}): Course {
  return {
    id: record.id,
    title: record.title,
    description: record.description,
    send_time_local: record.send_time_local,
    is_published: record.is_published,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

export class PrismaCourseRepository implements CourseRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Course | null> {
    const row = await this.prisma.course.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async list(): Promise<Course[]> {
    const rows = await this.prisma.course.findMany({
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async create(record: CreateCourseRecord): Promise<Course> {
    const row = await this.prisma.course.create({
      data: {
        id: record.id,
        title: record.title,
        description: record.description,
        send_time_local: record.send_time_local,
        is_published: record.is_published,
        created_at: record.created_at,
        updated_at: record.updated_at,
      },
    });
    return toDomain(row);
  }

  async update(id: string, patch: UpdateCourseRecord): Promise<Course | null> {
    try {
      const row = await this.prisma.course.update({
        where: { id },
        data: {
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.description !== undefined
            ? { description: patch.description }
            : {}),
          ...(patch.send_time_local !== undefined
            ? { send_time_local: patch.send_time_local }
            : {}),
          ...(patch.is_published !== undefined
            ? { is_published: patch.is_published }
            : {}),
          updated_at: patch.updated_at,
        },
      });
      return toDomain(row);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }

  async deleteById(id: string): Promise<boolean> {
    try {
      await this.prisma.course.delete({ where: { id } });
      return true;
    } catch (error) {
      if (isRecordNotFoundError(error)) return false;
      throw error;
    }
  }
}
