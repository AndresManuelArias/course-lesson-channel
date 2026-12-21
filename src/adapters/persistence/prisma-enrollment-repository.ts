import type { PrismaClient } from "@prisma/client";
import type { Enrollment, EnrollmentStatus } from "@/domain/entities";
import type {
  CreateEnrollmentRecord,
  EnrollmentRepositoryPort,
  UpdateEnrollmentRecord,
} from "@/application/ports/out";
import { isRecordNotFoundError } from "./prisma-errors";

function toDomain(record: {
  id: string;
  user_id: string;
  course_id: string;
  current_order_index: number;
  status: string;
  last_sent_at: Date | null;
  created_at: Date;
}): Enrollment {
  return {
    id: record.id,
    user_id: record.user_id,
    course_id: record.course_id,
    current_order_index: record.current_order_index,
    status: record.status as EnrollmentStatus,
    last_sent_at: record.last_sent_at,
    created_at: record.created_at,
  };
}

export class PrismaEnrollmentRepository implements EnrollmentRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Enrollment | null> {
    const row = await this.prisma.enrollment.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByUserAndCourse(
    userId: string,
    courseId: string,
  ): Promise<Enrollment | null> {
    const row = await this.prisma.enrollment.findUnique({
      where: {
        user_id_course_id: { user_id: userId, course_id: courseId },
      },
    });
    return row ? toDomain(row) : null;
  }

  async list(): Promise<Enrollment[]> {
    const rows = await this.prisma.enrollment.findMany({
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async listByUserId(userId: string): Promise<Enrollment[]> {
    const rows = await this.prisma.enrollment.findMany({
      where: { user_id: userId },
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async listByCourseId(courseId: string): Promise<Enrollment[]> {
    const rows = await this.prisma.enrollment.findMany({
      where: { course_id: courseId },
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async listActive(): Promise<Enrollment[]> {
    const rows = await this.prisma.enrollment.findMany({
      where: { status: "ACTIVE" },
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async create(record: CreateEnrollmentRecord): Promise<Enrollment> {
    const row = await this.prisma.enrollment.create({
      data: {
        id: record.id,
        user_id: record.user_id,
        course_id: record.course_id,
        current_order_index: record.current_order_index,
        status: record.status,
        last_sent_at: record.last_sent_at,
        created_at: record.created_at,
      },
    });
    return toDomain(row);
  }

  async update(
    id: string,
    patch: UpdateEnrollmentRecord,
  ): Promise<Enrollment | null> {
    try {
      const row = await this.prisma.enrollment.update({
        where: { id },
        data: {
          ...(patch.current_order_index !== undefined
            ? { current_order_index: patch.current_order_index }
            : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.last_sent_at !== undefined
            ? { last_sent_at: patch.last_sent_at }
            : {}),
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
      await this.prisma.enrollment.delete({ where: { id } });
      return true;
    } catch (error) {
      if (isRecordNotFoundError(error)) return false;
      throw error;
    }
  }
}
