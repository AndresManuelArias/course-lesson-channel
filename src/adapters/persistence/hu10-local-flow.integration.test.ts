import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

import { LocalSimulatorAdapter } from "@/adapters/whatsapp";
import { PrismaCourseRepository } from "@/adapters/persistence/prisma-course-repository";
import { PrismaEnrollmentRepository } from "@/adapters/persistence/prisma-enrollment-repository";
import { PrismaLessonDeliveryRepository } from "@/adapters/persistence/prisma-lesson-delivery-repository";
import { PrismaLessonRepository } from "@/adapters/persistence/prisma-lesson-repository";
import { PrismaUserRepository } from "@/adapters/persistence/prisma-user-repository";

import type { ClockPort, IdGeneratorPort } from "@/application/ports/out";
import {
  CreateCourseUseCase,
  CreateLessonUseCase,
  EnrollUserInCourseUseCase,
  MarkDeliveryReadUseCase,
  RegisterUserUseCase,
  RunDailyLessonsCronUseCase,
} from "@/application/usecases";
import { EnrollmentStatus, LessonContentType } from "@/domain/entities";

function loadMigrationSqls(): string[] {
  const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");
  const dirs = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  return dirs.map((dir) =>
    fs.readFileSync(path.join(migrationsDir, dir, "migration.sql"), "utf8"),
  );
}

function splitSqlStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function applyMigration(prisma: PrismaClient): Promise<void> {
  for (const sql of loadMigrationSqls()) {
    const statements = splitSqlStatements(sql);
    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
  }
}

class FixedClock implements ClockPort {
  constructor(private readonly fixedNow: Date) {}
  now(): Date {
    return this.fixedNow;
  }
}

class SequenceIdGenerator implements IdGeneratorPort {
  private n = 0;
  constructor(private readonly prefix: string) {}
  generate(): string {
    this.n += 1;
    return `${this.prefix}-${this.n}`;
  }
}

describe("HU-10 local flow (integration): block / advance / close", () => {
  let prisma: PrismaClient;
  let tmpDir: string;

  let courses: PrismaCourseRepository;
  let lessons: PrismaLessonRepository;
  let users: PrismaUserRepository;
  let enrollments: PrismaEnrollmentRepository;
  let deliveries: PrismaLessonDeliveryRepository;

  // Deterministic fixtures
  const fixedNow = new Date("2026-03-10T15:00:00.000Z");
  const day1 = "2026-03-10";
  const day2 = "2026-03-11";
  const day3 = "2026-03-12";

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "holy-course-hu10-"));
    const dbPath = path.join(tmpDir, "test.db");
    prisma = new PrismaClient({
      datasources: { db: { url: `file:${dbPath}?connection_limit=1` } },
    });
    await prisma.$connect();
    await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON");
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000");
    await applyMigration(prisma);

    courses = new PrismaCourseRepository(prisma);
    lessons = new PrismaLessonRepository(prisma);
    users = new PrismaUserRepository(prisma);
    enrollments = new PrismaEnrollmentRepository(prisma);
    deliveries = new PrismaLessonDeliveryRepository(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    // Clean in FK-safe order.
    await prisma.lessonDelivery.deleteMany();
    await prisma.enrollment.deleteMany();
    await prisma.lesson.deleteMany();
    await prisma.course.deleteMany();
    await prisma.user.deleteMany();
  });

  it("sends first lesson, blocks while unread, advances after read, and completes on last read", async () => {
    const clock = new FixedClock(fixedNow);
    const ids = new SequenceIdGenerator("id");

    // Real use cases for setup (deterministic IDs: id-1..id-5)
    const registerUser = new RegisterUserUseCase(users, ids, clock);
    const createCourse = new CreateCourseUseCase(courses, ids, clock);
    const createLesson = new CreateLessonUseCase(lessons, courses, ids, clock);
    const enrollUser = new EnrollUserInCourseUseCase(
      enrollments,
      users,
      courses,
      ids,
      clock,
    );

    const user = await registerUser.execute({
      name: "Ada",
      whatsapp_phone: "+573001112233",
      timezone: "America/Bogota",
      opted_in: true,
      is_active: true,
    });
    const course = await createCourse.execute({
      title: "Curso Bíblico",
      description: "Intro",
      send_time_local: "09:00",
      is_published: true,
    });
    const lesson1 = await createLesson.execute({
      course_id: course.id,
      order_index: 1,
      title: "Lección 1",
      content_type: LessonContentType.AUDIO,
      media_url: "https://cdn.test/l1.mp3",
      caption: "Cap 1",
    });
    const lesson2 = await createLesson.execute({
      course_id: course.id,
      order_index: 2,
      title: "Lección 2",
      content_type: LessonContentType.LINK,
      external_url: "https://example.test/l2",
      caption: "Cap 2",
    });
    const enrollment = await enrollUser.execute({
      user_id: user.id,
      course_id: course.id,
    });

    // Deterministic WhatsApp simulator (no external calls).
    const whatsapp = new LocalSimulatorAdapter({
      idFactory: (() => {
        let n = 0;
        return () => `wamid-sim-${++n}`;
      })(),
      now: () => fixedNow,
      log: false,
    });

    // Cron delivery IDs are deterministic too (continues sequence: id-6, id-7, ...)
    const cronIds = ids;
    const runCron = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      clock,
      cronIds,
    );
    const markRead = new MarkDeliveryReadUseCase(
      deliveries,
      lessons,
      enrollments,
      clock,
    );

    // 1) First cron run sends the first lesson.
    const r1 = await runCron.execute({ scheduledForDate: day1 });
    expect(r1.sent).toBe(1);
    expect(r1.failed).toBe(0);
    expect(r1.results[0]).toMatchObject({
      outcome: "SENT",
      enrollmentId: enrollment.id,
      userId: user.id,
      courseId: course.id,
      lessonId: lesson1.id,
    });

    expect(whatsapp.sentMessages).toHaveLength(1);
    expect(whatsapp.sentMessages[0]).toMatchObject({
      providerMessageId: "wamid-sim-1",
      toPhone: "+573001112233",
      lessonTitle: "Lección 1",
      contentType: LessonContentType.AUDIO,
      mediaUrl: "https://cdn.test/l1.mp3",
    });

    const d1 = await deliveries.findByEnrollmentLessonAndScheduledDate(
      enrollment.id,
      lesson1.id,
      day1,
    );
    expect(d1).not.toBeNull();
    expect(d1?.status).toBe("SENT");
    expect(d1?.sent_at?.toISOString()).toBe(fixedNow.toISOString());
    expect(d1?.provider_message_id).toBe("wamid-sim-1");
    expect(d1?.viewed_at).toBeNull();

    const afterFirstSend = await enrollments.findById(enrollment.id);
    expect(afterFirstSend?.current_order_index).toBe(2);
    expect(afterFirstSend?.status).toBe(EnrollmentStatus.ACTIVE);
    expect(afterFirstSend?.last_sent_at?.toISOString()).toBe(
      fixedNow.toISOString(),
    );

    // 1b) Idempotent rerun for the same day/key (partial-failure scenario):
    // delivery was SENT but pointer was not advanced. Cron must not resend; it
    // should report ALREADY_SENT and self-heal the pointer.
    await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { current_order_index: 1 },
    });
    const r1rerun = await runCron.execute({ scheduledForDate: day1 });
    expect(r1rerun.sent).toBe(0);
    expect(r1rerun.skipped).toBe(1);
    expect(r1rerun.results[0]).toMatchObject({
      outcome: "SKIPPED_ALREADY_SENT",
      enrollmentId: enrollment.id,
      lessonId: lesson1.id,
      deliveryId: d1?.id,
    });
    expect(whatsapp.sentMessages).toHaveLength(1); // no duplicate WhatsApp send
    const d1Rows = await prisma.lessonDelivery.findMany({
      where: { enrollment_id: enrollment.id, lesson_id: lesson1.id },
    });
    expect(d1Rows).toHaveLength(1);
    expect(d1Rows[0]?.provider_message_id).toBe("wamid-sim-1");
    const afterRerun = await enrollments.findById(enrollment.id);
    expect(afterRerun?.current_order_index).toBe(2); // healed

    // 2) Next cron run is blocked while previous lesson is not read (read-gate).
    const r2 = await runCron.execute({ scheduledForDate: day2 });
    expect(r2.sent).toBe(0);
    expect(r2.skipped).toBe(1);
    expect(r2.results[0]).toMatchObject({
      outcome: "SKIPPED_READ_GATE",
      enrollmentId: enrollment.id,
      lessonId: lesson2.id, // target lesson was lesson 2, but gate blocked it
    });
    // No new WhatsApp send and no delivery created for lesson 2.
    expect(whatsapp.sentMessages).toHaveLength(1);
    const d2Blocked = await deliveries.findByEnrollmentLessonAndScheduledDate(
      enrollment.id,
      lesson2.id,
      day2,
    );
    expect(d2Blocked).toBeNull();

    // 3) Mark lesson 1 as read, then next cron run sends lesson 2 (advance).
    const read1 = await markRead.execute({ deliveryId: d1!.id });
    expect(read1.outcome).toBe("MARKED_READ");
    expect(read1.changed).toBe(true);
    expect(read1.completed).toBe(false); // lesson 1 is not the last
    expect(read1.transitionedToCompleted).toBe(false);
    expect(read1.delivery?.viewed_at?.toISOString()).toBe(fixedNow.toISOString());
    expect(read1.enrollment?.status).toBe(EnrollmentStatus.ACTIVE);

    // Duplicate read event is idempotent (no timestamp overwrite, no state regression).
    const read1Again = await markRead.execute({ deliveryId: d1!.id });
    expect(read1Again.outcome).toBe("ALREADY_READ");
    expect(read1Again.changed).toBe(false);
    expect(read1Again.delivery?.viewed_at?.toISOString()).toBe(
      fixedNow.toISOString(),
    );

    const r3 = await runCron.execute({ scheduledForDate: day2 });
    expect(r3.sent).toBe(1);
    expect(r3.results[0]).toMatchObject({
      outcome: "SENT",
      lessonId: lesson2.id,
    });

    expect(whatsapp.sentMessages).toHaveLength(2);
    expect(whatsapp.sentMessages[1]).toMatchObject({
      providerMessageId: "wamid-sim-2",
      toPhone: "+573001112233",
      lessonTitle: "Lección 2",
      contentType: LessonContentType.LINK,
      externalUrl: "https://example.test/l2",
    });

    const d2 = await deliveries.findByEnrollmentLessonAndScheduledDate(
      enrollment.id,
      lesson2.id,
      day2,
    );
    expect(d2).not.toBeNull();
    if (!d2) throw new Error("expected lesson 2 delivery");
    expect(d2.status).toBe("SENT");
    expect(d2.viewed_at).toBeNull();

    const afterSecondSend = await enrollments.findById(enrollment.id);
    expect(afterSecondSend?.current_order_index).toBe(3); // advanced past last lesson
    expect(afterSecondSend?.status).toBe(EnrollmentStatus.ACTIVE);

    // Idempotent rerun for day2 (partial-failure scenario): pointer stuck at 2 but
    // lesson 2 delivery already SENT for day2. No duplicate send; pointer heals.
    await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { current_order_index: 2 },
    });
    const r3rerun = await runCron.execute({ scheduledForDate: day2 });
    expect(r3rerun.sent).toBe(0);
    expect(r3rerun.skipped).toBe(1);
    expect(r3rerun.results[0]).toMatchObject({
      outcome: "SKIPPED_ALREADY_SENT",
      lessonId: lesson2.id,
      deliveryId: d2.id,
    });
    expect(whatsapp.sentMessages).toHaveLength(2); // still only 2 sends total
    const afterRerun2 = await enrollments.findById(enrollment.id);
    expect(afterRerun2?.current_order_index).toBe(3); // healed

    // 4) Mark last lesson as read => enrollment is COMPLETED (close).
    const read2 = await markRead.execute({ deliveryId: d2!.id });
    expect(read2.outcome).toBe("MARKED_READ");
    expect(read2.changed).toBe(true);
    expect(read2.completed).toBe(true);
    expect(read2.transitionedToCompleted).toBe(true);
    expect(read2.enrollment?.status).toBe(EnrollmentStatus.COMPLETED);

    const finalEnrollment = await enrollments.findById(enrollment.id);
    expect(finalEnrollment?.status).toBe(EnrollmentStatus.COMPLETED);

    // Extra safety: a further cron run does nothing harmful (enrollment no longer ACTIVE).
    const r4 = await runCron.execute({ scheduledForDate: day3 });
    expect(r4.sent).toBe(0);
    expect(r4.processed).toBe(0); // listActive() returns none
    expect(whatsapp.sentMessages).toHaveLength(2);
  });
});
