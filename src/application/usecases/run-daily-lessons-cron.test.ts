import { describe, expect, it, vi } from "vitest";

import { EnrollmentStatus, LessonContentType, LessonDeliveryStatus } from "@/domain/entities";
import type { Course, Enrollment, Lesson, LessonDelivery, User } from "@/domain/entities";
import type {
  ClockPort,
  CourseRepositoryPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
  WhatsAppPort,
} from "@/application/ports/out";

import { RunDailyLessonsCronUseCase } from "./run-daily-lessons-cron";

const fixedNow = new Date("2026-02-01T12:00:00Z");
const scheduledForDate = "2026-02-01";

const makeClock = (): ClockPort => ({ now: () => fixedNow });
const makeIds = (ids: string[] = ["id-1"]): IdGeneratorPort => {
  let i = 0;
  return { generate: () => ids[Math.min(i++, ids.length - 1)] };
};

const makeUser = (overrides: Partial<User> = {}): User => ({
  id: "user-1",
  name: "Ada",
  whatsapp_phone: "+573001112233",
  timezone: "America/Bogota",
  opted_in: true,
  is_active: true,
  created_at: fixedNow,
  ...overrides,
});

const makeLesson = (overrides: Partial<Lesson> = {}): Lesson => ({
  id: "lesson-1",
  course_id: "course-1",
  order_index: 1,
  title: "Leccion 1",
  content_type: LessonContentType.AUDIO,
  media_url: "https://example.com/a.mp3",
  external_url: null,
  caption: "Hola",
  created_at: fixedNow,
  ...overrides,
});

const makeCourse = (overrides: Partial<Course> = {}): Course => ({
  id: "course-1",
  title: "Curso 1",
  description: "Desc",
  send_time_local: "07:00", // matches fixedNow (12:00Z) in America/Bogota (UTC-5)
  is_published: true,
  created_at: fixedNow,
  updated_at: fixedNow,
  ...overrides,
});

const makeEnrollment = (overrides: Partial<Enrollment> = {}): Enrollment => ({
  id: "enr-1",
  user_id: "user-1",
  course_id: "course-1",
  current_order_index: 1,
  status: EnrollmentStatus.ACTIVE,
  last_sent_at: null,
  created_at: fixedNow,
  ...overrides,
});

const makeDelivery = (overrides: Partial<LessonDelivery> = {}): LessonDelivery => ({
  id: "del-1",
  user_id: "user-1",
  enrollment_id: "enr-1",
  lesson_id: "lesson-1",
  scheduled_for_date: scheduledForDate,
  status: LessonDeliveryStatus.SENT,
  sent_at: fixedNow,
  viewed_at: null,
  read_source: null,
  read_note: null,
  provider_message_id: "wamid-1",
  error_message: null,
  created_at: fixedNow,
  ...overrides,
});

const makePendingDelivery = (overrides: Partial<LessonDelivery> = {}): LessonDelivery =>
  makeDelivery({
    status: LessonDeliveryStatus.PENDING,
    sent_at: null,
    viewed_at: null,
  read_source: null,
  read_note: null,
    provider_message_id: null,
    error_message: null,
    ...overrides,
  });

function makeRepos(overrides?: {
  enrollments?: Partial<EnrollmentRepositoryPort>;
  lessons?: Partial<LessonRepositoryPort>;
  deliveries?: Partial<LessonDeliveryRepositoryPort>;
  users?: Partial<UserRepositoryPort>;
  whatsapp?: Partial<WhatsAppPort>;
}) {
  const enrollments: EnrollmentRepositoryPort = {
    findById: vi.fn(),
    findByUserAndCourse: vi.fn(),
    list: vi.fn().mockResolvedValue([]),
    listByUserId: vi.fn(),
    listByCourseId: vi.fn(),
    listActive: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn().mockImplementation(async (_id, patch) => makeEnrollment(patch as Partial<Enrollment>)),
    deleteById: vi.fn().mockResolvedValue(false),
    ...overrides?.enrollments,
  };

  const lessons: LessonRepositoryPort = {
    findById: vi.fn(),
    listByCourseId: vi.fn(),
    findByCourseAndOrder: vi.fn(),
    countByCourseId: vi.fn(),
    findMaxOrderIndexByCourseId: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    ...overrides?.lessons,
  };

  const deliveries: LessonDeliveryRepositoryPort = {
    findById: vi.fn(),
    findByEnrollmentLessonAndScheduledDate: vi.fn().mockResolvedValue(null),
    findByEnrollmentAndLesson: vi.fn().mockResolvedValue(null),
    findByProviderMessageId: vi.fn().mockResolvedValue(null),
    listByEnrollmentId: vi.fn().mockResolvedValue([]),
    listByUserId: vi.fn().mockResolvedValue([]),
    findLatestUnreadSentByUserId: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockImplementation(async (r) => makeDelivery({ ...r })),
    claimForSend: vi.fn().mockResolvedValue({ delivery: makePendingDelivery({ id: "del-claim" }), claimed: true }),
    markViewedIfNull: vi.fn().mockResolvedValue({ outcome: "NOT_FOUND" }),
    update: vi.fn().mockImplementation(async (id, patch) => makeDelivery({ id, ...(patch as Partial<LessonDelivery>) })),
    ...overrides?.deliveries,
  };

  const users: UserRepositoryPort = {
    findById: vi.fn().mockResolvedValue(makeUser()),
    findByWhatsappPhone: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteById: vi.fn(),
    ...overrides?.users,
  };

  const whatsapp: WhatsAppPort = {
    sendLessonMessage: vi.fn().mockResolvedValue({ providerMessageId: "wamid-123" }),
    ...overrides?.whatsapp,
  };

  return { enrollments, lessons, deliveries, users, whatsapp };
}

describe("RunDailyLessonsCronUseCase", () => {
  it("sends first lesson (order 1), records SENT delivery, and advances enrollment pointer (HU-05)", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({
          delivery: makePendingDelivery({ id: "del-new" }),
          claimed: true,
        }),
        update: vi.fn().mockImplementation(async (id, patch) =>
          makeDelivery({ id, status: LessonDeliveryStatus.SENT, ...(patch as Partial<LessonDelivery>) }),
        ),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["del-new"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).toHaveBeenCalledWith({
      toPhone: "+573001112233",
      lessonTitle: "Leccion 1",
      contentType: LessonContentType.AUDIO,
      mediaUrl: "https://example.com/a.mp3",
      externalUrl: null,
      caption: "Hola",
    });

    expect(deliveries.claimForSend).toHaveBeenCalledWith({
      id: "del-new",
      user_id: "user-1",
      enrollment_id: "enr-1",
      lesson_id: "lesson-1",
      scheduled_for_date: scheduledForDate,
      created_at: fixedNow,
    });

    expect(deliveries.update).toHaveBeenCalledWith("del-new", {
      status: LessonDeliveryStatus.SENT,
      sent_at: fixedNow,
      provider_message_id: "wamid-123",
      error_message: null,
    });

    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      last_sent_at: fixedNow,
      current_order_index: 2,
    });

    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);
    expect(result.results[0]).toMatchObject({
      outcome: "SENT",
      enrollmentId: "enr-1",
      lessonId: "lesson-1",
      deliveryId: "del-new",
    });
  });

  it("blocks when previous lesson was not viewed (read-gate, HU-06)", async () => {
    const prevLesson = makeLesson({ id: "lesson-1", order_index: 1 });
    const targetLesson = makeLesson({ id: "lesson-2", order_index: 2, title: "Leccion 2" });

    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: {
        listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 2 })]),
      },
      lessons: {
        findByCourseAndOrder: vi.fn().mockImplementation(async (_courseId: string, order: number) => {
          if (order === 2) return targetLesson;
          if (order === 1) return prevLesson;
          return null;
        }),
      },
      deliveries: {
        // previous delivery exists but not viewed
        findByEnrollmentAndLesson: vi.fn().mockResolvedValue(
          makeDelivery({ lesson_id: "lesson-1", viewed_at: null }),
        ),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(deliveries.claimForSend).not.toHaveBeenCalled();
    expect(deliveries.create).not.toHaveBeenCalled();
    expect(result.sent).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_READ_GATE",
      lessonId: "lesson-2",
    });
  });

  it("skips when a successful delivery already exists for same day (idempotent cron, HU-08)", async () => {
    const existing = makeDelivery({
      id: "del-1",
      status: LessonDeliveryStatus.SENT,
      sent_at: fixedNow,
      lesson_id: "lesson-1",
    });
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: {
        listActive: vi.fn().mockResolvedValue([
          makeEnrollment({ current_order_index: 1, last_sent_at: fixedNow }),
        ]),
      },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ id: "lesson-1", order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({ delivery: existing, claimed: false }),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(deliveries.create).not.toHaveBeenCalled();
    expect(deliveries.update).not.toHaveBeenCalled();
    // no duplicate send; pointer is stale in this setup so self-heal may advance it (covered explicitly below)
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_ALREADY_SENT",
      deliveryId: "del-1",
    });
  });

  it("self-heals stale pointer when delivery is already SENT but enrollment.current_order_index was not advanced", async () => {
    const existing = makeDelivery({
      id: "del-sent",
      status: LessonDeliveryStatus.SENT,
      sent_at: fixedNow,
      lesson_id: "lesson-1",
    });
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: {
        listActive: vi.fn().mockResolvedValue([
          makeEnrollment({ current_order_index: 1, last_sent_at: null }),
        ]),
      },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ id: "lesson-1", order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({ delivery: existing, claimed: false }),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["unused"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(deliveries.update).not.toHaveBeenCalled();
    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      current_order_index: 2,
      last_sent_at: fixedNow,
    });
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_ALREADY_SENT",
      deliveryId: "del-sent",
      lessonId: "lesson-1",
    });
  });

  it("skips safely when another worker owns an in-flight PENDING claim (no double-send)", async () => {
    const pending = makePendingDelivery({ id: "del-pending" });
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({ delivery: pending, claimed: false }),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["unused"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(deliveries.update).not.toHaveBeenCalled();
    expect(enrollments.update).not.toHaveBeenCalled();
    expect(result.skipped).toBe(1);
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_IN_FLIGHT",
      deliveryId: "del-pending",
    });
  });

  it("completes enrollment when no lesson exists for current_order_index", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 99 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(null) },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      status: EnrollmentStatus.COMPLETED,
    });
    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(deliveries.claimForSend).not.toHaveBeenCalled();
    expect(result.completed).toBe(1);
    expect(result.results[0].outcome).toBe("COMPLETED_NO_LESSON");
  });

  it("records FAILED delivery and does not advance enrollment when provider send fails", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({
          delivery: makePendingDelivery({ id: "del-fail" }),
          claimed: true,
        }),
        update: vi.fn().mockImplementation(async (id, patch) => makeDelivery({ id, ...(patch as Partial<LessonDelivery>) })),
      },
      whatsapp: {
        sendLessonMessage: vi.fn().mockRejectedValue(new Error("provider down")),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["del-fail"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(deliveries.claimForSend).toHaveBeenCalled();
    expect(deliveries.update).toHaveBeenCalledWith("del-fail", {
      status: LessonDeliveryStatus.FAILED,
      sent_at: null,
      provider_message_id: null,
      error_message: "provider down",
    });
    // enrollment must NOT be advanced on failure
    expect(enrollments.update).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    expect(result.sent).toBe(0);
    expect(result.results[0]).toMatchObject({
      outcome: "FAILED_SEND",
      errorMessage: "provider down",
    });
  });

  it("retries a previous FAILED delivery when claim reclaims it (failed is not a successful send)", async () => {
    const reclaimedPending = makePendingDelivery({ id: "del-prev" }); // port reclaimed FAILED -> PENDING
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        claimForSend: vi.fn().mockResolvedValue({ delivery: reclaimedPending, claimed: true }),
        update: vi.fn().mockImplementation(async (id, patch) => makeDelivery({ id, ...(patch as Partial<LessonDelivery>) })),
      },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["should-not-be-used"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(whatsapp.sendLessonMessage).toHaveBeenCalledTimes(1);
    expect(deliveries.create).not.toHaveBeenCalled();
    expect(deliveries.update).toHaveBeenCalledWith("del-prev", {
      status: LessonDeliveryStatus.SENT,
      sent_at: fixedNow,
      provider_message_id: "wamid-123",
      error_message: null,
    });
    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      last_sent_at: fixedNow,
      current_order_index: 2,
    });
    expect(result.sent).toBe(1);
  });

  it("skips before sending when user is inactive or opted_out (user eligibility)", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      users: { findById: vi.fn().mockResolvedValue(makeUser({ is_active: false, opted_in: false })) },
    });

    const uc = new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      makeClock(),
      makeIds(["del-new"]),
    );

    const result = await uc.execute({ scheduledForDate });

    expect(deliveries.claimForSend).not.toHaveBeenCalled();
    expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    expect(result.results[0].outcome).toBe("SKIPPED_USER_NOT_ELIGIBLE");
    expect(result.skipped).toBe(1);
    expect(result.sent).toBe(0);
  });

  describe("dueNow mode (minute scheduling)", () => {
    const makeCoursesRepo = (course: Course | null = makeCourse()): CourseRepositoryPort => ({
      findById: vi.fn().mockResolvedValue(course),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    });

    it("sends only when local time matches send_time_local and uses user's timezone local date as scheduledForDate", async () => {
      // fixedNow = 2026-02-01T02:00:00Z => America/Bogota local is 2026-01-31 21:00
      const boundaryNow = new Date("2026-02-01T02:00:00Z");
      const clock: ClockPort = { now: () => boundaryNow };
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
        lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
        deliveries: {
          claimForSend: vi.fn().mockResolvedValue({
            delivery: makePendingDelivery({ id: "del-due" }),
            claimed: true,
          }),
          update: vi.fn().mockImplementation(async (id, patch) => makeDelivery({ id, ...(patch as Partial<LessonDelivery>) })),
        },
        users: { findById: vi.fn().mockResolvedValue(makeUser({ timezone: "America/Bogota" })) },
      });
      const courses = makeCoursesRepo(makeCourse({ send_time_local: "21:00", is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments,
        lessons,
        deliveries,
        users,
        whatsapp,
        clock,
        makeIds(["del-due"]),
        courses,
      );

      const result = await uc.execute({ dueNow: true });

      expect(whatsapp.sendLessonMessage).toHaveBeenCalledTimes(1);
      expect(deliveries.claimForSend).toHaveBeenCalledWith({
        id: "del-due",
        user_id: "user-1",
        enrollment_id: "enr-1",
        lesson_id: "lesson-1",
        scheduled_for_date: "2026-01-31", // local date in user's timezone, not UTC
        created_at: boundaryNow,
      });
      expect(result).toMatchObject({ processed: 1, sent: 1, skipped: 0, failed: 0 });
      expect(result.results[0]).toMatchObject({
        outcome: "SENT",
        scheduledForDate: "2026-01-31",
      });
    });

    it("skips not-due enrollment (local time does not match send_time_local)", async () => {
      // fixedNow 12:00Z => America/Bogota 07:00, but course sends at 08:00
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment()]) },
      });
      const courses = makeCoursesRepo(makeCourse({ send_time_local: "08:00", is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-1" });

      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
      expect(deliveries.claimForSend).not.toHaveBeenCalled();
      expect(result).toMatchObject({ processed: 1, sent: 0, skipped: 1 });
      expect(result.results[0]).toMatchObject({
        outcome: "SKIPPED_NOT_DUE",
        enrollmentId: "enr-1",
        scheduledForDate: "2026-02-01",
      });
    });

    it("does not process non-due enrollments when not targeted (stays quiet, no side effects)", async () => {
      // fixedNow 12:00Z => Bogota 07:00, course sends at 09:00 => not due
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: {
          listActive: vi.fn().mockResolvedValue([
            makeEnrollment({ id: "enr-a", course_id: "course-1" }),
            makeEnrollment({ id: "enr-b", course_id: "course-1" }),
          ]),
        },
      });
      const courses = makeCoursesRepo(makeCourse({ send_time_local: "09:00", is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true });

      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
      expect(deliveries.claimForSend).not.toHaveBeenCalled();
      expect(lessons.findByCourseAndOrder).not.toHaveBeenCalled();
      expect(enrollments.update).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        scheduledForDate: "DUE_NOW",
        processed: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
      });
      expect(result.results).toEqual([]);
    });

    it("skips invalid timezone (reported when onlyEnrollmentId is targeted)", async () => {
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment()]) },
        users: { findById: vi.fn().mockResolvedValue(makeUser({ timezone: "Mars/Olympus" })) },
      });
      const courses = makeCoursesRepo(makeCourse({ is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-1" });

      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
      expect(deliveries.claimForSend).not.toHaveBeenCalled();
      expect(result.results[0]).toMatchObject({
        outcome: "SKIPPED_INVALID_TIMEZONE",
        enrollmentId: "enr-1",
      });
      expect(result.results[0].errorMessage).toMatch(/Invalid timezone/);
      expect(result.skipped).toBe(1);
    });

    it("skips unpublished course in dueNow mode", async () => {
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment()]) },
      });
      const courses = makeCoursesRepo(makeCourse({ is_published: false, send_time_local: "07:00" }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-1" });

      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
      expect(result.results[0]).toMatchObject({ outcome: "SKIPPED_NOT_DUE" });
      expect(result.skipped).toBe(1);
    });

    it("skips when course is missing in dueNow mode", async () => {
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment()]) },
      });
      const courses = makeCoursesRepo(null);

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-1" });

      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
      expect(result.results[0]).toMatchObject({ outcome: "SKIPPED_MISSING_COURSE" });
    });

    it("supports onlyEnrollmentId: processes only the targeted enrollment among many", async () => {
      const enrTarget = makeEnrollment({ id: "enr-target", user_id: "user-1", course_id: "course-1", current_order_index: 1 });
      const enrOther = makeEnrollment({ id: "enr-other", user_id: "user-2", course_id: "course-1", current_order_index: 1 });
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([enrTarget, enrOther]) },
        lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
        deliveries: {
          claimForSend: vi.fn().mockResolvedValue({
            delivery: makePendingDelivery({ id: "del-target" }),
            claimed: true,
          }),
          update: vi.fn().mockImplementation(async (id, patch) => makeDelivery({ id, ...(patch as Partial<LessonDelivery>) })),
        },
      });
      const courses = makeCoursesRepo(makeCourse({ send_time_local: "07:00", is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(["del-target"]), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-target" });

      expect(result.processed).toBe(1);
      expect(result.sent).toBe(1);
      expect(result.results).toHaveLength(1);
      expect(result.results[0]).toMatchObject({ enrollmentId: "enr-target", outcome: "SENT" });
      expect(whatsapp.sendLessonMessage).toHaveBeenCalledTimes(1);
      expect(deliveries.claimForSend).toHaveBeenCalledTimes(1);
      expect(deliveries.claimForSend).toHaveBeenCalledWith(
        expect.objectContaining({ enrollment_id: "enr-target" }),
      );
    });

    it("throws when neither dueNow nor scheduledForDate is provided (manual mode guard)", async () => {
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos();
      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(),
      );

      await expect(uc.execute({} as never)).rejects.toThrow(
        "scheduledForDate is required when dueNow is false",
      );
    });

    it("reports missing user in dueNow mode when onlyEnrollmentId is targeted", async () => {
      const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
        enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment()]) },
        users: { findById: vi.fn().mockResolvedValue(null) },
      });
      const courses = makeCoursesRepo(makeCourse({ is_published: true }));

      const uc = new RunDailyLessonsCronUseCase(
        enrollments, lessons, deliveries, users, whatsapp, makeClock(), makeIds(), courses,
      );

      const result = await uc.execute({ dueNow: true, onlyEnrollmentId: "enr-1" });

      expect(result.results[0]).toMatchObject({ outcome: "SKIPPED_MISSING_USER" });
      expect(whatsapp.sendLessonMessage).not.toHaveBeenCalled();
    });
  });
});
