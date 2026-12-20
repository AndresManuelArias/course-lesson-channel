import { describe, expect, it, vi } from "vitest";

import { EnrollmentStatus, LessonContentType, LessonDeliveryStatus } from "@/domain/entities";
import type { Enrollment, Lesson, LessonDelivery, User } from "@/domain/entities";
import type {
  ClockPort,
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
  provider_message_id: "wamid-1",
  error_message: null,
  created_at: fixedNow,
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
    listByUserId: vi.fn(),
    listByCourseId: vi.fn(),
    listActive: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn().mockImplementation(async (_id, patch) => makeEnrollment(patch as Partial<Enrollment>)),
    ...overrides?.enrollments,
  };

  const lessons: LessonRepositoryPort = {
    findById: vi.fn(),
    listByCourseId: vi.fn(),
    findByCourseAndOrder: vi.fn(),
    countByCourseId: vi.fn(),
    create: vi.fn(),
    ...overrides?.lessons,
  };

  const deliveries: LessonDeliveryRepositoryPort = {
    findById: vi.fn(),
    findByEnrollmentLessonAndScheduledDate: vi.fn().mockResolvedValue(null),
    findByEnrollmentAndLesson: vi.fn().mockResolvedValue(null),
    listByEnrollmentId: vi.fn(),
    listByUserId: vi.fn(),
    create: vi.fn().mockImplementation(async (r) => makeDelivery({ ...r })),
    update: vi.fn().mockImplementation(async (_id, patch) => makeDelivery({ ...(patch as Partial<LessonDelivery>) })),
    ...overrides?.deliveries,
  };

  const users: UserRepositoryPort = {
    findById: vi.fn().mockResolvedValue(makeUser()),
    findByWhatsappPhone: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    ...overrides?.users,
  };

  const whatsapp: WhatsAppPort = {
    sendLessonMessage: vi.fn().mockResolvedValue({ providerMessageId: "wamid-123" }),
    ...overrides?.whatsapp,
  };

  return { enrollments, lessons, deliveries, users, whatsapp };
}

describe("RunDailyLessonsCronUseCase", () => {
  it("sends first lesson (order 1) and records SENT delivery (HU-05)", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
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

    expect(deliveries.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "del-new",
        enrollment_id: "enr-1",
        lesson_id: "lesson-1",
        scheduled_for_date: scheduledForDate,
        status: LessonDeliveryStatus.SENT,
        sent_at: fixedNow,
        viewed_at: null,
        provider_message_id: "wamid-123",
        error_message: null,
      }),
    );

    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      last_sent_at: fixedNow,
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
    expect(deliveries.create).not.toHaveBeenCalled();
    expect(result.sent).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_READ_GATE",
      lessonId: "lesson-2",
    });
  });

  it("skips when a successful delivery already exists for same day (idempotent cron, HU-08)", async () => {
    const existing = makeDelivery({ status: LessonDeliveryStatus.SENT });
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        findByEnrollmentLessonAndScheduledDate: vi.fn().mockResolvedValue(existing),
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
    expect(result.results[0]).toMatchObject({
      outcome: "SKIPPED_ALREADY_SENT",
      deliveryId: "del-1",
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
    expect(result.completed).toBe(1);
    expect(result.results[0].outcome).toBe("COMPLETED_NO_LESSON");
  });

  it("records FAILED delivery and does not mark SENT when provider send fails", async () => {
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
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

    expect(deliveries.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "del-fail",
        status: LessonDeliveryStatus.FAILED,
        sent_at: null,
        provider_message_id: null,
        error_message: "provider down",
      }),
    );
    // enrollment.last_sent_at must NOT be updated on failure
    expect(enrollments.update).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    expect(result.sent).toBe(0);
    expect(result.results[0]).toMatchObject({
      outcome: "FAILED_SEND",
      errorMessage: "provider down",
    });
  });

  it("retries a previous FAILED delivery (failed is not a successful send)", async () => {
    const failedExisting = makeDelivery({
      id: "del-prev",
      status: LessonDeliveryStatus.FAILED,
      sent_at: null,
      provider_message_id: null,
      error_message: "old error",
    });
    const { enrollments, lessons, deliveries, users, whatsapp } = makeRepos({
      enrollments: { listActive: vi.fn().mockResolvedValue([makeEnrollment({ current_order_index: 1 })]) },
      lessons: { findByCourseAndOrder: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })) },
      deliveries: {
        findByEnrollmentLessonAndScheduledDate: vi.fn().mockResolvedValue(failedExisting),
        update: vi.fn().mockResolvedValue({ ...failedExisting, status: LessonDeliveryStatus.SENT }),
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
    expect(result.sent).toBe(1);
  });
});
