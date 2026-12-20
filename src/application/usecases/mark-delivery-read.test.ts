import { describe, expect, it, vi } from "vitest";

import { EnrollmentStatus, LessonContentType, LessonDeliveryStatus } from "@/domain/entities";
import type { Enrollment, Lesson, LessonDelivery } from "@/domain/entities";
import type {
  ClockPort,
  EnrollmentRepositoryPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
} from "@/application/ports/out";

import { MarkDeliveryReadUseCase } from "./mark-delivery-read";

const fixedNow = new Date("2026-02-01T12:00:00Z");
const makeClock = (): ClockPort => ({ now: () => fixedNow });

const makeLesson = (overrides: Partial<Lesson> = {}): Lesson => ({
  id: "lesson-1",
  course_id: "course-1",
  order_index: 1,
  title: "Leccion 1",
  content_type: LessonContentType.AUDIO,
  media_url: "https://example.com/a.mp3",
  external_url: null,
  caption: null,
  created_at: fixedNow,
  ...overrides,
});

const makeEnrollment = (overrides: Partial<Enrollment> = {}): Enrollment => ({
  id: "enr-1",
  user_id: "user-1",
  course_id: "course-1",
  current_order_index: 1,
  status: EnrollmentStatus.ACTIVE,
  last_sent_at: fixedNow,
  created_at: fixedNow,
  ...overrides,
});

const makeDelivery = (overrides: Partial<LessonDelivery> = {}): LessonDelivery => ({
  id: "del-1",
  user_id: "user-1",
  enrollment_id: "enr-1",
  lesson_id: "lesson-1",
  scheduled_for_date: "2026-02-01",
  status: LessonDeliveryStatus.SENT,
  sent_at: fixedNow,
  viewed_at: null,
  provider_message_id: "wamid-1",
  error_message: null,
  created_at: fixedNow,
  ...overrides,
});

function makeRepos(overrides?: {
  deliveries?: Partial<LessonDeliveryRepositoryPort>;
  lessons?: Partial<LessonRepositoryPort>;
  enrollments?: Partial<EnrollmentRepositoryPort>;
}) {
  const deliveries: LessonDeliveryRepositoryPort = {
    findById: vi.fn().mockResolvedValue(makeDelivery()),
    findByEnrollmentLessonAndScheduledDate: vi.fn(),
    findByEnrollmentAndLesson: vi.fn(),
    listByEnrollmentId: vi.fn(),
    listByUserId: vi.fn(),
    create: vi.fn(),
    claimForSend: vi.fn(),
    update: vi.fn().mockImplementation(async (_id, patch) =>
      makeDelivery({ ...(patch as Partial<LessonDelivery>) }),
    ),
    ...overrides?.deliveries,
  };

  const lessons: LessonRepositoryPort = {
    findById: vi.fn().mockResolvedValue(makeLesson()),
    listByCourseId: vi.fn(),
    findByCourseAndOrder: vi.fn(),
    countByCourseId: vi.fn().mockResolvedValue(3),
    create: vi.fn(),
    ...overrides?.lessons,
  };

  const enrollments: EnrollmentRepositoryPort = {
    findById: vi.fn().mockResolvedValue(makeEnrollment()),
    findByUserAndCourse: vi.fn(),
    listByUserId: vi.fn(),
    listByCourseId: vi.fn(),
    listActive: vi.fn(),
    create: vi.fn(),
    update: vi.fn().mockImplementation(async (_id, patch) =>
      makeEnrollment({ ...(patch as Partial<Enrollment>) }),
    ),
    ...overrides?.enrollments,
  };

  return { deliveries, lessons, enrollments };
}

describe("MarkDeliveryReadUseCase", () => {
  it("marks delivery as read (sets viewed_at once) (HU-10)", async () => {
    const { deliveries, lessons, enrollments } = makeRepos({
      lessons: {
        findById: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })),
        countByCourseId: vi.fn().mockResolvedValue(3),
      },
    });

    const uc = new MarkDeliveryReadUseCase(deliveries, lessons, enrollments, makeClock());
    const result = await uc.execute({ deliveryId: "del-1" });

    expect(deliveries.update).toHaveBeenCalledWith("del-1", {
      viewed_at: fixedNow,
    });
    expect(result.outcome).toBe("MARKED_READ");
    expect(result.changed).toBe(true);
    expect(result.delivery?.viewed_at).toEqual(fixedNow);
    // not last lesson => no completion
    expect(enrollments.update).not.toHaveBeenCalled();
    expect(result.completed).toBe(false);
  });

  it("is idempotent: does not overwrite viewed_at on repeated read event (HU-10)", async () => {
    const existingViewedAt = new Date("2026-02-01T10:00:00Z");
    const { deliveries, lessons, enrollments } = makeRepos({
      deliveries: {
        findById: vi.fn().mockResolvedValue(
          makeDelivery({ viewed_at: existingViewedAt }),
        ),
      },
      lessons: {
        findById: vi.fn().mockResolvedValue(makeLesson({ order_index: 1 })),
        countByCourseId: vi.fn().mockResolvedValue(3),
      },
    });

    const uc = new MarkDeliveryReadUseCase(deliveries, lessons, enrollments, makeClock());
    const result = await uc.execute({ deliveryId: "del-1" });

    expect(deliveries.update).not.toHaveBeenCalled();
    expect(result.outcome).toBe("ALREADY_READ");
    expect(result.changed).toBe(false);
    expect(result.delivery?.viewed_at).toEqual(existingViewedAt);
  });

  it("completes enrollment when the read lesson is the last lesson (HU-07, HU-10)", async () => {
    const { deliveries, lessons, enrollments } = makeRepos({
      lessons: {
        findById: vi.fn().mockResolvedValue(makeLesson({ order_index: 3 })),
        countByCourseId: vi.fn().mockResolvedValue(3),
      },
      enrollments: {
        findById: vi.fn().mockResolvedValue(makeEnrollment({ status: EnrollmentStatus.ACTIVE })),
        update: vi.fn().mockImplementation(async (_id, patch) =>
          makeEnrollment({ status: (patch as Partial<Enrollment>).status ?? EnrollmentStatus.ACTIVE }),
        ),
      },
    });

    const uc = new MarkDeliveryReadUseCase(deliveries, lessons, enrollments, makeClock());
    const result = await uc.execute({ deliveryId: "del-1" });

    expect(deliveries.update).toHaveBeenCalledWith("del-1", { viewed_at: fixedNow });
    expect(enrollments.update).toHaveBeenCalledWith("enr-1", {
      status: EnrollmentStatus.COMPLETED,
    });
    expect(result.changed).toBe(true);
    expect(result.completed).toBe(true);
    expect(result.enrollment?.status).toBe(EnrollmentStatus.COMPLETED);
  });

  it("returns DELIVERY_NOT_FOUND when delivery does not exist", async () => {
    const { deliveries, lessons, enrollments } = makeRepos({
      deliveries: { findById: vi.fn().mockResolvedValue(null) },
    });

    const uc = new MarkDeliveryReadUseCase(deliveries, lessons, enrollments, makeClock());
    const result = await uc.execute({ deliveryId: "missing" });

    expect(result.outcome).toBe("DELIVERY_NOT_FOUND");
    expect(result.delivery).toBeNull();
    expect(result.changed).toBe(false);
  });
});
