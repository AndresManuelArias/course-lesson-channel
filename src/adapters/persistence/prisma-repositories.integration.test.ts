import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaCourseRepository } from "./prisma-course-repository";
import { PrismaEnrollmentRepository } from "./prisma-enrollment-repository";
import { PrismaLessonDeliveryRepository } from "./prisma-lesson-delivery-repository";
import { PrismaLessonRepository } from "./prisma-lesson-repository";
import { PrismaUserRepository } from "./prisma-user-repository";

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

describe("Prisma repositories (integration)", () => {
  let prisma: PrismaClient;
  let tmpDir: string;

  let courses: PrismaCourseRepository;
  let lessons: PrismaLessonRepository;
  let users: PrismaUserRepository;
  let enrollments: PrismaEnrollmentRepository;
  let deliveries: PrismaLessonDeliveryRepository;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "holy-course-prisma-"));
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

  // --- helpers / fixtures ---
  const t = (iso: string) => new Date(iso);

  async function seedUser(id = "u1", phone = "+521111111111") {
    return users.create({
      id,
      name: "User " + id,
      whatsapp_phone: phone,
      timezone: "America/Mexico_City",
      opted_in: true,
      is_active: true,
      created_at: t("2026-01-01T00:00:00Z"),
    });
  }

  async function seedCourse(id = "c1") {
    return courses.create({
      id,
      title: "Course " + id,
      description: "Desc",
      send_time_local: "09:00",
      is_published: true,
      created_at: t("2026-01-01T00:00:00Z"),
      updated_at: t("2026-01-01T00:00:00Z"),
    });
  }

  async function seedLesson(id: string, courseId: string, order: number) {
    return lessons.create({
      id,
      course_id: courseId,
      order_index: order,
      title: `Lesson ${order}`,
      content_type: "audio",
      media_url: `https://cdn.test/${id}.mp3`,
      external_url: null,
      caption: null,
      created_at: t("2026-01-01T00:00:00Z"),
    });
  }

  async function seedEnrollment(id = "e1", userId = "u1", courseId = "c1") {
    return enrollments.create({
      id,
      user_id: userId,
      course_id: courseId,
      current_order_index: 1,
      status: "ACTIVE",
      last_sent_at: null,
      created_at: t("2026-01-01T00:00:00Z"),
    });
  }

  async function seedDeliveryGraph() {
    const user = await seedUser();
    const course = await seedCourse();
    const lesson1 = await seedLesson("l1", course.id, 1);
    const lesson2 = await seedLesson("l2", course.id, 2);
    const enrollment = await seedEnrollment("e1", user.id, course.id);
    return { user, course, lesson1, lesson2, enrollment };
  }

  it("user repo: create/find/list and unique phone", async () => {
    const created = await seedUser("u1", "+521111111111");
    expect(created.whatsapp_phone).toBe("+521111111111");

    const byId = await users.findById("u1");
    expect(byId?.name).toBe("User u1");

    const byPhone = await users.findByWhatsappPhone("+521111111111");
    expect(byPhone?.id).toBe("u1");

    const missing = await users.findByWhatsappPhone("+529999999999");
    expect(missing).toBeNull();

    const list = await users.list();
    expect(list.map((u) => u.id)).toEqual(["u1"]);

    await expect(seedUser("u2", "+521111111111")).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("course repo: create/find/list/update and update missing returns null", async () => {
    await seedCourse("c1");
    await courses.create({
      id: "c2",
      title: "Course c2",
      description: "D2",
      send_time_local: "10:00",
      is_published: false,
      created_at: t("2026-01-02T00:00:00Z"),
      updated_at: t("2026-01-02T00:00:00Z"),
    });

    expect((await courses.findById("c1"))?.title).toBe("Course c1");
    expect(await courses.findById("missing")).toBeNull();
    expect((await courses.list()).map((c) => c.id)).toEqual(["c1", "c2"]);

    const updated = await courses.update("c1", {
      title: "Updated",
      is_published: false,
      updated_at: t("2026-01-03T00:00:00Z"),
    });
    expect(updated?.title).toBe("Updated");
    expect(updated?.is_published).toBe(false);
    expect(updated?.updated_at.toISOString()).toBe("2026-01-03T00:00:00.000Z");

    const missing = await courses.update("missing", {
      updated_at: t("2026-01-03T00:00:00Z"),
    });
    expect(missing).toBeNull();
  });

  it("lesson repo: CRUD-like queries, ordering, max order with gaps, unique order", async () => {
    await seedCourse("c1");
    await seedCourse("c2");
    await seedLesson("l1", "c1", 1);
    await seedLesson("l4", "c1", 4); // gap (no 2,3)
    await seedLesson("l2", "c1", 2);
    await seedLesson("other", "c2", 1);

    expect((await lessons.findById("l4"))?.order_index).toBe(4);
    expect(await lessons.findById("missing")).toBeNull();

    const listed = await lessons.listByCourseId("c1");
    expect(listed.map((l) => l.order_index)).toEqual([1, 2, 4]); // ordered asc

    const byOrder = await lessons.findByCourseAndOrder("c1", 4);
    expect(byOrder?.id).toBe("l4");
    expect(await lessons.findByCourseAndOrder("c1", 3)).toBeNull();

    expect(await lessons.countByCourseId("c1")).toBe(3);
    expect(await lessons.findMaxOrderIndexByCourseId("c1")).toBe(4);
    expect(await lessons.findMaxOrderIndexByCourseId("c2")).toBe(1);

    // Empty course
    await seedCourse("c3");
    expect(await lessons.findMaxOrderIndexByCourseId("c3")).toBeNull();

    // Unique (course_id, order_index)
    await expect(seedLesson("dup", "c1", 4)).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("enrollment repo: create/find/list/update and uniqueness", async () => {
    await seedUser("u1", "+521111111111");
    await seedUser("u2", "+522222222222");
    await seedCourse("c1");
    await seedCourse("c2");

    await seedEnrollment("e1", "u1", "c1");
    await enrollments.create({
      id: "e2",
      user_id: "u1",
      course_id: "c2",
      current_order_index: 1,
      status: "COMPLETED",
      last_sent_at: t("2026-01-05T09:00:00Z"),
      created_at: t("2026-01-02T00:00:00Z"),
    });
    await enrollments.create({
      id: "e3",
      user_id: "u2",
      course_id: "c1",
      current_order_index: 2,
      status: "ACTIVE",
      last_sent_at: null,
      created_at: t("2026-01-03T00:00:00Z"),
    });

    expect((await enrollments.findById("e1"))?.status).toBe("ACTIVE");
    expect(await enrollments.findById("missing")).toBeNull();

    const byPair = await enrollments.findByUserAndCourse("u1", "c1");
    expect(byPair?.id).toBe("e1");

    expect((await enrollments.listByUserId("u1")).map((e) => e.id)).toEqual([
      "e1",
      "e2",
    ]);
    expect((await enrollments.listByCourseId("c1")).map((e) => e.id).sort()).toEqual([
      "e1",
      "e3",
    ]);

    const active = await enrollments.listActive();
    expect(active.map((e) => e.id).sort()).toEqual(["e1", "e3"]);

    const updated = await enrollments.update("e1", {
      current_order_index: 2,
      status: "COMPLETED",
      last_sent_at: t("2026-01-06T09:00:00Z"),
    });
    expect(updated?.current_order_index).toBe(2);
    expect(updated?.status).toBe("COMPLETED");
    expect(updated?.last_sent_at?.toISOString()).toBe("2026-01-06T09:00:00.000Z");

    expect(await enrollments.update("missing", { status: "ACTIVE" })).toBeNull();

    // Unique (user_id, course_id)
    await expect(seedEnrollment("dup", "u1", "c1")).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("delivery repo: create/find/list/update and idempotency lookup", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    const created = await deliveries.create({
      id: "d1",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "SENT",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid-1",
      error_message: null,
      created_at: t("2026-01-10T09:00:00Z"),
    });
    expect(created.status).toBe("SENT");

    expect((await deliveries.findById("d1"))?.provider_message_id).toBe("wamid-1");
    expect(await deliveries.findById("missing")).toBeNull();

    const byKey = await deliveries.findByEnrollmentLessonAndScheduledDate(
      enrollment.id,
      lesson1.id,
      "2026-01-10",
    );
    expect(byKey?.id).toBe("d1");
    expect(
      await deliveries.findByEnrollmentLessonAndScheduledDate(
        enrollment.id,
        lesson1.id,
        "2026-01-11",
      ),
    ).toBeNull();

    const byEnrollmentLesson = await deliveries.findByEnrollmentAndLesson(
      enrollment.id,
      lesson1.id,
    );
    expect(byEnrollmentLesson?.id).toBe("d1");

    expect((await deliveries.listByEnrollmentId(enrollment.id)).map((d) => d.id)).toEqual([
      "d1",
    ]);
    expect((await deliveries.listByUserId(user.id)).map((d) => d.id)).toEqual(["d1"]);

    const updated = await deliveries.update("d1", {
      status: "DELIVERED",
      viewed_at: t("2026-01-10T10:00:00Z"),
      error_message: null,
    });
    expect(updated?.status).toBe("DELIVERED");
    expect(updated?.viewed_at?.toISOString()).toBe("2026-01-10T10:00:00.000Z");
    expect(await deliveries.update("missing", { status: "FAILED" })).toBeNull();
  });

  it("delivery repo: findByEnrollmentAndLesson returns most recent record", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    await deliveries.create({
      id: "d-old",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "FAILED",
      sent_at: null,
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: null,
      error_message: "boom",
      created_at: t("2026-01-10T09:00:00Z"),
    });
    // different day => different unique key; represents retry on another scheduled date
    // but same enrollment+lesson; ensure "latest" by created_at is returned
    await deliveries.create({
      id: "d-new",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-11",
      status: "SENT",
      sent_at: t("2026-01-11T09:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid-2",
      error_message: null,
      created_at: t("2026-01-11T09:00:00Z"),
    });

    const found = await deliveries.findByEnrollmentAndLesson(enrollment.id, lesson1.id);
    expect(found?.id).toBe("d-new");
  });

  it("claimForSend: creates PENDING when none exists (claimed=true)", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    const result = await deliveries.claimForSend({
      id: "d-claim",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      created_at: t("2026-01-10T09:00:00Z"),
    });

    expect(result.claimed).toBe(true);
    expect(result.delivery.id).toBe("d-claim");
    expect(result.delivery.status).toBe("PENDING");
    expect(result.delivery.sent_at).toBeNull();
    expect(result.delivery.viewed_at).toBeNull();
    expect(result.delivery.provider_message_id).toBeNull();
    expect(result.delivery.error_message).toBeNull();

    // Only one row for the idempotency key.
    const rows = await prisma.lessonDelivery.findMany({
      where: { enrollment_id: enrollment.id, lesson_id: lesson1.id },
    });
    expect(rows).toHaveLength(1);
  });

  it("DB unique constraint: rejects duplicate delivery for same enrollment+lesson+scheduled_for_date", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    await deliveries.create({
      id: "d1",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "SENT",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid-1",
      error_message: null,
      created_at: t("2026-01-10T09:00:00Z"),
    });

    // Same idempotency key, different id => DB must reject (protects against double-send).
    await expect(
      deliveries.create({
        id: "d1-dup",
        user_id: user.id,
        enrollment_id: enrollment.id,
        lesson_id: lesson1.id,
        scheduled_for_date: "2026-01-10",
        status: "PENDING",
        sent_at: null,
        viewed_at: null,
  read_source: null,
  read_note: null,
        provider_message_id: null,
        error_message: null,
        created_at: t("2026-01-10T09:01:00Z"),
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    // A different scheduled day is a different idempotency key and is allowed.
    const otherDay = await deliveries.create({
      id: "d2-other-day",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-11",
      status: "PENDING",
      sent_at: null,
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: null,
      error_message: null,
      created_at: t("2026-01-11T09:00:00Z"),
    });
    expect(otherDay.scheduled_for_date).toBe("2026-01-11");
  });

  it("claimForSend: returns existing PENDING/SENT/DELIVERED as not claimed", async () => {
    const { user, lesson1, lesson2, enrollment } = await seedDeliveryGraph();

    const cases = [
      {
        id: "d-pending",
        lesson_id: lesson1.id,
        scheduled_for_date: "2026-01-10",
        status: "PENDING" as const,
        sent_at: null,
        provider_message_id: null,
      },
      {
        id: "d-sent",
        lesson_id: lesson1.id,
        scheduled_for_date: "2026-01-11",
        status: "SENT" as const,
        sent_at: t("2026-01-11T09:00:00Z"),
        provider_message_id: "wamid-sent",
      },
      {
        id: "d-delivered",
        lesson_id: lesson2.id,
        scheduled_for_date: "2026-01-10",
        status: "DELIVERED" as const,
        sent_at: t("2026-01-10T09:00:00Z"),
        provider_message_id: "wamid-delivered",
      },
    ];

    for (const c of cases) {
      await deliveries.create({
        id: c.id,
        user_id: user.id,
        enrollment_id: enrollment.id,
        lesson_id: c.lesson_id,
        scheduled_for_date: c.scheduled_for_date,
        status: c.status,
        sent_at: c.sent_at,
        viewed_at: null,
  read_source: null,
  read_note: null,
        provider_message_id: c.provider_message_id,
        error_message: null,
        created_at: t("2026-01-10T09:00:00Z"),
      });

      const result = await deliveries.claimForSend({
        id: `${c.id}-other`,
        user_id: user.id,
        enrollment_id: enrollment.id,
        lesson_id: c.lesson_id,
        scheduled_for_date: c.scheduled_for_date,
        created_at: t("2026-01-10T09:05:00Z"),
      });

      expect(result.claimed).toBe(false);
      expect(result.delivery.id).toBe(c.id);
      expect(result.delivery.status).toBe(c.status);
      expect(result.delivery.provider_message_id).toBe(c.provider_message_id);
    }

    // No duplicate rows created for any key.
    const rows = await prisma.lessonDelivery.findMany({
      where: { enrollment_id: enrollment.id },
    });
    expect(rows).toHaveLength(cases.length);
  });

  it("claimForSend: reclaims FAILED atomically (claimed=true) and clears send fields", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    await deliveries.create({
      id: "d-failed",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "FAILED",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid-failed",
      error_message: "provider timeout",
      created_at: t("2026-01-10T09:00:00Z"),
    });

    const result = await deliveries.claimForSend({
      id: "d-new-attempt",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      created_at: t("2026-01-10T09:05:00Z"),
    });

    expect(result.claimed).toBe(true);
    expect(result.delivery.id).toBe("d-failed"); // same row reclaimed
    expect(result.delivery.status).toBe("PENDING");
    expect(result.delivery.sent_at).toBeNull();
    expect(result.delivery.provider_message_id).toBeNull();
    expect(result.delivery.error_message).toBeNull();

    // Still a single row.
    const rows = await prisma.lessonDelivery.findMany({
      where: {
        enrollment_id: enrollment.id,
        lesson_id: lesson1.id,
        scheduled_for_date: "2026-01-10",
      },
    });
    expect(rows).toHaveLength(1);
  });

  it("claimForSend: concurrent claimers produce exactly one owner", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();

    const inputBase = {
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      created_at: t("2026-01-10T09:00:00Z"),
    };

    // Fire concurrent claims. SQLite serializes writes; the important contract is:
    // exactly one claimed=true and no duplicate row.
    const results = await Promise.all([
      deliveries.claimForSend({ ...inputBase, id: "d-a" }),
      deliveries.claimForSend({ ...inputBase, id: "d-b" }),
      deliveries.claimForSend({ ...inputBase, id: "d-c" }),
    ]);

    const claimed = results.filter((r) => r.claimed);
    const notClaimed = results.filter((r) => !r.claimed);
    expect(claimed).toHaveLength(1);
    expect(notClaimed).toHaveLength(2);
    expect(claimed[0].delivery.status).toBe("PENDING");

    const rows = await prisma.lessonDelivery.findMany({
      where: {
        enrollment_id: enrollment.id,
        lesson_id: lesson1.id,
        scheduled_for_date: "2026-01-10",
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("PENDING");
  });

  it("markViewedIfNull: NOT_FOUND when missing", async () => {
    const result = await deliveries.markViewedIfNull(
      "missing",
      t("2026-01-10T10:00:00Z"),
    );
    expect(result).toEqual({ outcome: "NOT_FOUND" });
  });

  it("markViewedIfNull: sets viewed_at once (atomic/idempotent) and persists read_source", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();
    await deliveries.create({
      id: "d1",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "SENT",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
      read_source: null,
      read_note: null,
      provider_message_id: "wamid-1",
      error_message: null,
      created_at: t("2026-01-10T09:00:00Z"),
    });

    const first = await deliveries.markViewedIfNull(
      "d1",
      t("2026-01-10T10:00:00Z"),
      { readSource: "USER_REPLY", readNote: "reply" },
    );
    expect(first.outcome).toBe("UPDATED");
    if (first.outcome === "UPDATED") {
      expect(first.delivery.viewed_at?.toISOString()).toBe(
        "2026-01-10T10:00:00.000Z",
      );
      expect(first.delivery.read_source).toBe("USER_REPLY");
      expect(first.delivery.read_note).toBe("reply");
    }

    // Second call must NOT overwrite the original timestamp/source.
    const second = await deliveries.markViewedIfNull(
      "d1",
      t("2026-01-10T10:05:00Z"),
      { readSource: "RECEIPT", readNote: "receipt" },
    );
    expect(second.outcome).toBe("ALREADY_VIEWED");
    if (second.outcome === "ALREADY_VIEWED") {
      expect(second.delivery.viewed_at?.toISOString()).toBe(
        "2026-01-10T10:00:00.000Z",
      );
      expect(second.delivery.read_source).toBe("USER_REPLY");
      expect(second.delivery.read_note).toBe("reply");
    }

    const stored = await deliveries.findById("d1");
    expect(stored?.viewed_at?.toISOString()).toBe("2026-01-10T10:00:00.000Z");
    expect(stored?.read_source).toBe("USER_REPLY");
  });

  it("findLatestUnreadSentByUserId: returns latest unread SENT/DELIVERED delivery", async () => {
    const { user, lesson1, lesson2, enrollment } = await seedDeliveryGraph();
    // older read delivery
    await deliveries.create({
      id: "d-old-read",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-09",
      status: "SENT",
      sent_at: t("2026-01-09T09:00:00Z"),
      viewed_at: t("2026-01-09T10:00:00Z"),
      read_source: "RECEIPT",
      read_note: null,
      provider_message_id: "wamid-old",
      error_message: null,
      created_at: t("2026-01-09T09:00:00Z"),
    });

    // unread sent candidate (latest)
    await deliveries.create({
      id: "d-unread",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson2.id,
      scheduled_for_date: "2026-01-10",
      status: "SENT",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
      read_source: null,
      read_note: null,
      provider_message_id: "wamid-new",
      error_message: null,
      created_at: t("2026-01-10T09:00:00Z"),
    });

    const found = await deliveries.findLatestUnreadSentByUserId(user.id);
    expect(found?.id).toBe("d-unread");
  });

  it("findByProviderMessageId: returns matching delivery (for Meta webhook lookup)", async () => {
    const { user, lesson1, enrollment } = await seedDeliveryGraph();
    await deliveries.create({
      id: "d-wamid",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson1.id,
      scheduled_for_date: "2026-01-10",
      status: "SENT",
      sent_at: t("2026-01-10T09:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid.HBgM123",
      error_message: null,
      created_at: t("2026-01-10T09:00:00Z"),
    });

    const found = await deliveries.findByProviderMessageId("wamid.HBgM123");
    expect(found?.id).toBe("d-wamid");

    const missing = await deliveries.findByProviderMessageId("wamid.nope");
    expect(missing).toBeNull();

    const blank = await deliveries.findByProviderMessageId("   ");
    expect(blank).toBeNull();
  });
});
