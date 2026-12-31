import type { PrismaClient } from "@prisma/client";
import type {
  LessonDelivery,
  LessonDeliveryStatus,
  ScheduledDate,
} from "@/domain/entities";
import type {
  ClaimLessonDeliveryInput,
  ClaimLessonDeliveryResult,
  CreateLessonDeliveryRecord,
  LessonDeliveryRepositoryPort,
  MarkDeliveryViewedIfNullResult,
  UpdateLessonDeliveryRecord,
} from "@/application/ports/out";
import { isRecordNotFoundError, isUniqueConstraintError } from "./prisma-errors";

function toDomain(record: {
  id: string;
  user_id: string;
  enrollment_id: string;
  lesson_id: string;
  scheduled_for_date: string;
  status: string;
  sent_at: Date | null;
  viewed_at: Date | null;
  read_source: string | null;
  read_note: string | null;
  provider_message_id: string | null;
  error_message: string | null;
  created_at: Date;
}): LessonDelivery {
  return {
    id: record.id,
    user_id: record.user_id,
    enrollment_id: record.enrollment_id,
    lesson_id: record.lesson_id,
    scheduled_for_date: record.scheduled_for_date as ScheduledDate,
    status: record.status as LessonDeliveryStatus,
    sent_at: record.sent_at,
    viewed_at: record.viewed_at,
    read_source: record.read_source,
    read_note: record.read_note,
    provider_message_id: record.provider_message_id,
    error_message: record.error_message,
    created_at: record.created_at,
  };
}

const IDEMPOTENCY_KEY = (input: {
  enrollment_id: string;
  lesson_id: string;
  scheduled_for_date: string;
}) => ({
  enrollment_id_lesson_id_scheduled_for_date: {
    enrollment_id: input.enrollment_id,
    lesson_id: input.lesson_id,
    scheduled_for_date: input.scheduled_for_date,
  },
});

export class PrismaLessonDeliveryRepository
  implements LessonDeliveryRepositoryPort
{
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<LessonDelivery | null> {
    const row = await this.prisma.lessonDelivery.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByEnrollmentLessonAndScheduledDate(
    enrollmentId: string,
    lessonId: string,
    scheduledForDate: ScheduledDate,
  ): Promise<LessonDelivery | null> {
    const row = await this.prisma.lessonDelivery.findUnique({
      where: IDEMPOTENCY_KEY({
        enrollment_id: enrollmentId,
        lesson_id: lessonId,
        scheduled_for_date: scheduledForDate,
      }),
    });
    return row ? toDomain(row) : null;
  }

  async findByEnrollmentAndLesson(
    enrollmentId: string,
    lessonId: string,
  ): Promise<LessonDelivery | null> {
    const row = await this.prisma.lessonDelivery.findFirst({
      where: { enrollment_id: enrollmentId, lesson_id: lessonId },
      orderBy: { created_at: "desc" },
    });
    return row ? toDomain(row) : null;
  }

  async findByProviderMessageId(
    providerMessageId: string,
  ): Promise<LessonDelivery | null> {
    const normalized = providerMessageId.trim();
    if (normalized === "") return null;
    const row = await this.prisma.lessonDelivery.findFirst({
      where: { provider_message_id: normalized },
      orderBy: { created_at: "desc" },
    });
    return row ? toDomain(row) : null;
  }

  async listByEnrollmentId(enrollmentId: string): Promise<LessonDelivery[]> {
    const rows = await this.prisma.lessonDelivery.findMany({
      where: { enrollment_id: enrollmentId },
      orderBy: [{ scheduled_for_date: "asc" }, { created_at: "asc" }],
    });
    return rows.map(toDomain);
  }

  async listByUserId(userId: string): Promise<LessonDelivery[]> {
    const rows = await this.prisma.lessonDelivery.findMany({
      where: { user_id: userId },
      orderBy: [{ scheduled_for_date: "asc" }, { created_at: "asc" }],
    });
    return rows.map(toDomain);
  }

  async findLatestUnreadSentByUserId(userId: string): Promise<LessonDelivery | null> {
    const row = await this.prisma.lessonDelivery.findFirst({
      where: {
        user_id: userId,
        viewed_at: null,
        status: { in: ["SENT", "DELIVERED"] },
      },
      orderBy: [{ sent_at: "desc" }, { created_at: "desc" }],
    });
    return row ? toDomain(row) : null;
  }

  async create(record: CreateLessonDeliveryRecord): Promise<LessonDelivery> {
    const row = await this.prisma.lessonDelivery.create({
      data: {
        id: record.id,
        user_id: record.user_id,
        enrollment_id: record.enrollment_id,
        lesson_id: record.lesson_id,
        scheduled_for_date: record.scheduled_for_date,
        status: record.status,
        sent_at: record.sent_at,
        viewed_at: record.viewed_at,
        read_source: record.read_source ?? null,
        read_note: record.read_note ?? null,
        provider_message_id: record.provider_message_id,
        error_message: record.error_message,
        created_at: record.created_at,
      },
    });
    return toDomain(row);
  }

  /**
   * Atomic claim strategy (SQLite-safe):
   * 1) Try INSERT as PENDING. Unique constraint guarantees only one creator wins.
   * 2) If unique conflict: atomically UPDATE ... WHERE key AND status='FAILED'
   *    to reclaim a retryable delivery. Only one reclaimer wins.
   * 3) Otherwise return the existing row as not claimed.
   *
   * The create is atomic by DB unique key. The reclaim uses a conditional updateMany
   * (atomic predicate) so concurrent reclaimers cannot both win.
   */
  async claimForSend(
    input: ClaimLessonDeliveryInput,
  ): Promise<ClaimLessonDeliveryResult> {
    try {
      const created = await this.prisma.lessonDelivery.create({
        data: {
          id: input.id,
          user_id: input.user_id,
          enrollment_id: input.enrollment_id,
          lesson_id: input.lesson_id,
          scheduled_for_date: input.scheduled_for_date,
          status: "PENDING",
          sent_at: null,
          viewed_at: null,
          read_source: null,
          read_note: null,
          provider_message_id: null,
          error_message: null,
          created_at: input.created_at,
        },
      });
      return { delivery: toDomain(created), claimed: true };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
    }

    // Row exists for the idempotency key. Reclaim only if FAILED.
    // updateMany is atomic; count===1 means this caller won the reclaim.
    return this.prisma.$transaction(async (tx) => {
      const reclaimed = await tx.lessonDelivery.updateMany({
        where: {
          enrollment_id: input.enrollment_id,
          lesson_id: input.lesson_id,
          scheduled_for_date: input.scheduled_for_date,
          status: "FAILED",
        },
        data: {
          status: "PENDING",
          sent_at: null,
          provider_message_id: null,
          error_message: null,
        },
      });

      const existing = await tx.lessonDelivery.findUnique({
        where: IDEMPOTENCY_KEY(input),
      });
      if (!existing) {
        throw new Error(
          "LessonDelivery claim failed: row missing after unique conflict",
        );
      }

      if (reclaimed.count === 1) {
        return { delivery: toDomain(existing), claimed: true as const };
      }

      return { delivery: toDomain(existing), claimed: false as const };
    });
  }

  /**
   * Atomic conditional update: only sets viewed_at when currently null.
   * This prevents concurrent read events from overwriting the first timestamp.
   */
  async markViewedIfNull(
    deliveryId: string,
    viewedAt: Date,
    meta?: { readSource?: string | null; readNote?: string | null },
  ): Promise<MarkDeliveryViewedIfNullResult> {
    const updated = await this.prisma.lessonDelivery.updateMany({
      where: { id: deliveryId, viewed_at: null },
      data: {
        viewed_at: viewedAt,
        ...(meta?.readSource !== undefined ? { read_source: meta.readSource } : {}),
        ...(meta?.readNote !== undefined ? { read_note: meta.readNote } : {}),
      },
    });

    if (updated.count === 1) {
      const delivery = await this.prisma.lessonDelivery.findUnique({
        where: { id: deliveryId },
      });
      if (!delivery) {
        return { outcome: "NOT_FOUND" };
      }
      return { outcome: "UPDATED", delivery: toDomain(delivery) };
    }

    const existing = await this.prisma.lessonDelivery.findUnique({
      where: { id: deliveryId },
    });
    if (!existing) {
      return { outcome: "NOT_FOUND" };
    }
    return { outcome: "ALREADY_VIEWED", delivery: toDomain(existing) };
  }

  async update(
    id: string,
    patch: UpdateLessonDeliveryRecord,
  ): Promise<LessonDelivery | null> {
    try {
      const row = await this.prisma.lessonDelivery.update({
        where: { id },
        data: {
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.sent_at !== undefined ? { sent_at: patch.sent_at } : {}),
          ...(patch.viewed_at !== undefined
            ? { viewed_at: patch.viewed_at }
            : {}),
          ...(patch.read_source !== undefined
            ? { read_source: patch.read_source }
            : {}),
          ...(patch.read_note !== undefined
            ? { read_note: patch.read_note }
            : {}),
          ...(patch.provider_message_id !== undefined
            ? { provider_message_id: patch.provider_message_id }
            : {}),
          ...(patch.error_message !== undefined
            ? { error_message: patch.error_message }
            : {}),
        },
      });
      return toDomain(row);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }
}
