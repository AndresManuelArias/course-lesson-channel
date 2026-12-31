import { describe, expect, it, vi } from "vitest";

import { EnrollmentStatus, LessonContentType } from "@/domain/entities";
import type {
  Course,
  Enrollment,
  Lesson,
  LessonDelivery,
  User,
} from "@/domain/entities";
import type {
  ClockPort,
  CourseRepositoryPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
} from "@/application/ports/out";

import { CreateCourseUseCase } from "./create-course";
import { UpdateCourseUseCase } from "./update-course";
import { CreateLessonUseCase } from "./create-lesson";
import { UpdateLessonUseCase } from "./update-lesson";
import { DeleteLessonUseCase } from "./delete-lesson";
import { ListLessonsByCourseUseCase } from "./list-lessons-by-course";
import { RegisterUserUseCase } from "./register-user";
import { EnrollUserInCourseUseCase } from "./enroll-user-in-course";
import { ListDeliveriesUseCase } from "./list-deliveries";
import { ListEnrollmentsUseCase } from "./list-enrollments";

const fixedNow = new Date("2026-02-01T12:00:00Z");

const makeClock = (): ClockPort => ({ now: () => fixedNow });
const makeIds = (id = "id-1"): IdGeneratorPort => ({ generate: () => id });

const makeCourse = (overrides: Partial<Course> = {}): Course => ({
  id: "course-1",
  title: "Curso",
  description: "Desc",
  send_time_local: "08:00",
  is_published: false,
  created_at: fixedNow,
  updated_at: fixedNow,
  ...overrides,
});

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
  title: "L1",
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
  last_sent_at: null,
  created_at: fixedNow,
  ...overrides,
});

const makeDelivery = (
  overrides: Partial<LessonDelivery> = {},
): LessonDelivery => ({
  id: "del-1",
  user_id: "user-1",
  enrollment_id: "enr-1",
  lesson_id: "lesson-1",
  scheduled_for_date: "2026-02-01",
  status: "SENT",
  sent_at: fixedNow,
  viewed_at: null,
  read_source: null,
  read_note: null,
  provider_message_id: "wamid-1",
  error_message: null,
  created_at: fixedNow,
  ...overrides,
});

describe("application use cases (F1.6)", () => {
  it("CreateCourse creates a course with defaults and trimmed fields", async () => {
    const created = makeCourse({ title: "Mi Curso", description: "Hola" });
    const repo: CourseRepositoryPort = {
      findById: vi.fn(),
      list: vi.fn(),
      create: vi.fn().mockResolvedValue(created),
      update: vi.fn(),
      deleteById: vi.fn(),
    };

    const uc = new CreateCourseUseCase(repo, makeIds("course-1"), makeClock());
    const result = await uc.execute({
      title: "  Mi Curso  ",
      description: "  Hola  ",
      send_time_local: "08:00",
    });

    expect(repo.create).toHaveBeenCalledWith({
      id: "course-1",
      title: "Mi Curso",
      description: "Hola",
      send_time_local: "08:00",
      is_published: false,
      created_at: fixedNow,
      updated_at: fixedNow,
    });
    expect(result).toEqual(created);
  });

  it("UpdateCourse throws when course does not exist", async () => {
    const repo: CourseRepositoryPort = {
      findById: vi.fn().mockResolvedValue(null),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };

    const uc = new UpdateCourseUseCase(repo, makeClock());
    await expect(
      uc.execute({ courseId: "missing", title: "X" }),
    ).rejects.toThrow("Course not found: missing");
  });

  it("CreateLesson requires an existing course and rejects duplicate order", async () => {
    const courses: CourseRepositoryPort = {
      findById: vi.fn().mockResolvedValue(null),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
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
    };

    const uc = new CreateLessonUseCase(lessons, courses, makeIds(), makeClock());
    await expect(
      uc.execute({
        course_id: "course-1",
        order_index: 1,
        title: "L1",
        content_type: LessonContentType.AUDIO,
      }),
    ).rejects.toThrow("Course not found: course-1");

    // duplicate order
    (courses.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeCourse(),
    );
    (lessons.findByCourseAndOrder as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeLesson({ order_index: 1 }),
    );

    await expect(
      uc.execute({
        course_id: "course-1",
        order_index: 1,
        title: "L1",
        content_type: LessonContentType.AUDIO,
      }),
    ).rejects.toThrow("Lesson order_index 1 already exists for course course-1");
  });

  it("ListLessonsByCourse returns lessons sorted by order_index", async () => {
    const courses: CourseRepositoryPort = {
      findById: vi.fn().mockResolvedValue(makeCourse()),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };
    const lessons: LessonRepositoryPort = {
      findById: vi.fn(),
      listByCourseId: vi
        .fn()
        .mockResolvedValue([
          makeLesson({ id: "l2", order_index: 2 }),
          makeLesson({ id: "l1", order_index: 1 }),
        ]),
      findByCourseAndOrder: vi.fn(),
      countByCourseId: vi.fn(),
      findMaxOrderIndexByCourseId: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    const uc = new ListLessonsByCourseUseCase(lessons, courses);
    const result = await uc.execute({ courseId: "course-1" });
    expect(result.map((l) => l.order_index)).toEqual([1, 2]);
  });

  it("RegisterUser rejects duplicate whatsapp_phone", async () => {
    const users: UserRepositoryPort = {
      findById: vi.fn(),
      findByWhatsappPhone: vi.fn().mockResolvedValue(makeUser()),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };

    const uc = new RegisterUserUseCase(users, makeIds(), makeClock());
    await expect(
      uc.execute({
        name: "Ada",
        whatsapp_phone: "+573001112233",
        timezone: "America/Bogota",
      }),
    ).rejects.toThrow("User already exists for whatsapp_phone");
    expect(users.create).not.toHaveBeenCalled();
  });

  it("EnrollUserInCourse creates an ACTIVE enrollment starting at order 1 (HU-03)", async () => {
    const enrollments: EnrollmentRepositoryPort = {
      findById: vi.fn(),
      findByUserAndCourse: vi.fn().mockResolvedValue(null),
      list: vi.fn().mockResolvedValue([]),
      listByUserId: vi.fn(),
      listByCourseId: vi.fn(),
      listActive: vi.fn(),
      create: vi.fn().mockImplementation(async (r) => makeEnrollment({ ...r })),
      update: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(false),
    };
    const users: UserRepositoryPort = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      findByWhatsappPhone: vi.fn(),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };
    const courses: CourseRepositoryPort = {
      findById: vi.fn().mockResolvedValue(makeCourse()),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };

    const uc = new EnrollUserInCourseUseCase(
      enrollments,
      users,
      courses,
      makeIds("enr-1"),
      makeClock(),
    );
    const result = await uc.execute({ user_id: "user-1", course_id: "course-1" });

    expect(enrollments.create).toHaveBeenCalledWith({
      id: "enr-1",
      user_id: "user-1",
      course_id: "course-1",
      current_order_index: 1,
      status: EnrollmentStatus.ACTIVE,
      last_sent_at: null,
      created_at: fixedNow,
    });
    expect(result.status).toBe(EnrollmentStatus.ACTIVE);
    expect(result.current_order_index).toBe(1);
  });

  it("EnrollUserInCourse rejects missing user/course or duplicate enrollment", async () => {
    const enrollments: EnrollmentRepositoryPort = {
      findById: vi.fn(),
      findByUserAndCourse: vi.fn().mockResolvedValue(null),
      list: vi.fn().mockResolvedValue([]),
      listByUserId: vi.fn(),
      listByCourseId: vi.fn(),
      listActive: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(false),
    };
    const users: UserRepositoryPort = {
      findById: vi.fn().mockResolvedValue(null),
      findByWhatsappPhone: vi.fn(),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };
    const courses: CourseRepositoryPort = {
      findById: vi.fn().mockResolvedValue(makeCourse()),
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn(),
    };

    const uc = new EnrollUserInCourseUseCase(
      enrollments,
      users,
      courses,
      makeIds(),
      makeClock(),
    );

    await expect(
      uc.execute({ user_id: "user-1", course_id: "course-1" }),
    ).rejects.toThrow("User not found: user-1");

    (users.findById as ReturnType<typeof vi.fn>).mockResolvedValue(makeUser());
    (courses.findById as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(
      uc.execute({ user_id: "user-1", course_id: "course-1" }),
    ).rejects.toThrow("Course not found: course-1");

    (courses.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeCourse(),
    );
    (
      enrollments.findByUserAndCourse as ReturnType<typeof vi.fn>
    ).mockResolvedValue(makeEnrollment());
    await expect(
      uc.execute({ user_id: "user-1", course_id: "course-1" }),
    ).rejects.toThrow("Enrollment already exists");
  });

  it("ListDeliveries returns delivery history with enrollment context (HU-04)", async () => {
    const deliveries: LessonDeliveryRepositoryPort = {
      findById: vi.fn(),
      findByEnrollmentLessonAndScheduledDate: vi.fn(),
      findByEnrollmentAndLesson: vi.fn(),
      findByProviderMessageId: vi.fn().mockResolvedValue(null),
      listByEnrollmentId: vi.fn().mockResolvedValue([makeDelivery()]),
      listByUserId: vi.fn(),
    findLatestUnreadSentByUserId: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      claimForSend: vi.fn(),
      markViewedIfNull: vi.fn().mockResolvedValue({ outcome: "NOT_FOUND" }),
      update: vi.fn(),
    };
    const enrollments: EnrollmentRepositoryPort = {
      findById: vi.fn().mockResolvedValue(
        makeEnrollment({
          status: EnrollmentStatus.ACTIVE,
          current_order_index: 2,
          last_sent_at: fixedNow,
        }),
      ),
      findByUserAndCourse: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      listByUserId: vi.fn(),
      listByCourseId: vi.fn(),
      listActive: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(false),
    };

    const uc = new ListDeliveriesUseCase(deliveries, enrollments);
    const result = await uc.execute({ enrollmentId: "enr-1" });

    expect(result).toEqual([
      {
        delivery: makeDelivery(),
        enrollment_id: "enr-1",
        enrollment_status: EnrollmentStatus.ACTIVE,
        course_id: "course-1",
        current_order_index: 2,
        last_sent_at: fixedNow,
      },
    ]);
  });

  it("ListDeliveries requires enrollmentId or userId", async () => {
    const uc = new ListDeliveriesUseCase(
      {} as LessonDeliveryRepositoryPort,
      {} as EnrollmentRepositoryPort,
    );
    await expect(uc.execute({})).rejects.toThrow(
      "Either enrollmentId or userId is required",
    );
  });

  it("ListDeliveries by userId includes enrollment context (HU-04)", async () => {
    const deliveries: LessonDeliveryRepositoryPort = {
      findById: vi.fn(),
      findByEnrollmentLessonAndScheduledDate: vi.fn(),
      findByEnrollmentAndLesson: vi.fn(),
      findByProviderMessageId: vi.fn().mockResolvedValue(null),
      listByEnrollmentId: vi.fn(),
      listByUserId: vi.fn().mockResolvedValue([makeDelivery({ enrollment_id: "enr-1" })]),
      findLatestUnreadSentByUserId: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      claimForSend: vi.fn(),
      markViewedIfNull: vi.fn().mockResolvedValue({ outcome: "NOT_FOUND" }),
      update: vi.fn(),
    };
    const enrollments: EnrollmentRepositoryPort = {
      findById: vi.fn(),
      findByUserAndCourse: vi.fn(),
      list: vi.fn().mockResolvedValue([]),
      listByUserId: vi.fn().mockResolvedValue([
        makeEnrollment({
          id: "enr-1",
          current_order_index: 3,
          last_sent_at: fixedNow,
          status: EnrollmentStatus.ACTIVE,
        }),
      ]),
      listByCourseId: vi.fn(),
      listActive: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(false),
    };

    const uc = new ListDeliveriesUseCase(deliveries, enrollments);
    const result = await uc.execute({ userId: "user-1" });

    expect(result).toEqual([
      {
        delivery: makeDelivery({ enrollment_id: "enr-1" }),
        enrollment_id: "enr-1",
        enrollment_status: EnrollmentStatus.ACTIVE,
        course_id: "course-1",
        current_order_index: 3,
        last_sent_at: fixedNow,
      },
    ]);
  });

  it("ListEnrollments lists by user and falls back to all (HU-04)", async () => {
    const enrollmentsList = [makeEnrollment({ id: "enr-1" })];
    const enrollments: EnrollmentRepositoryPort = {
      findById: vi.fn(),
      findByUserAndCourse: vi.fn(),
      list: vi.fn().mockResolvedValue(enrollmentsList),
      listByUserId: vi.fn().mockResolvedValue(enrollmentsList),
      listByCourseId: vi.fn().mockResolvedValue(enrollmentsList),
      listActive: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteById: vi.fn().mockResolvedValue(false),
    };

    const uc = new ListEnrollmentsUseCase(enrollments);

    await expect(uc.execute({ userId: "user-1" })).resolves.toEqual(enrollmentsList);
    expect(enrollments.listByUserId).toHaveBeenCalledWith("user-1");

    await expect(uc.execute({ courseId: "course-1" })).resolves.toEqual(enrollmentsList);
    expect(enrollments.listByCourseId).toHaveBeenCalledWith("course-1");

    await expect(uc.execute({})).resolves.toEqual(enrollmentsList);
    expect(enrollments.list).toHaveBeenCalled();
  });

  it("UpdateLesson updates lesson fields and trims title", async () => {
    const existing = makeLesson({ id: "lesson-1", course_id: "course-1", order_index: 1, title: "Old" });
    const updated = makeLesson({ ...existing, title: "New", order_index: 2, caption: "Cap" });
    const lessons: LessonRepositoryPort = {
      findById: vi.fn().mockResolvedValue(existing),
      listByCourseId: vi.fn(),
      findByCourseAndOrder: vi.fn().mockResolvedValue(null),
      countByCourseId: vi.fn(),
      findMaxOrderIndexByCourseId: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue(updated),
      delete: vi.fn(),
    };

    const uc = new UpdateLessonUseCase(lessons);
    const result = await uc.execute({
      lessonId: "lesson-1",
      title: "  New  ",
      order_index: 2,
      caption: "  Cap  ",
    });

    expect(lessons.update).toHaveBeenCalledWith("lesson-1", {
      title: "New",
      order_index: 2,
      caption: "Cap",
    });
    expect(result).toEqual(updated);
  });

  it("UpdateLesson rejects missing lesson or duplicate order_index", async () => {
    const lessons: LessonRepositoryPort = {
      findById: vi.fn().mockResolvedValue(null),
      listByCourseId: vi.fn(),
      findByCourseAndOrder: vi.fn(),
      countByCourseId: vi.fn(),
      findMaxOrderIndexByCourseId: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    const uc = new UpdateLessonUseCase(lessons);
    await expect(uc.execute({ lessonId: "missing", title: "X" })).rejects.toThrow(
      "Lesson not found: missing",
    );

    const existing = makeLesson({ id: "lesson-1", course_id: "course-1", order_index: 1 });
    (lessons.findById as ReturnType<typeof vi.fn>).mockResolvedValue(existing);
    (lessons.findByCourseAndOrder as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeLesson({ id: "lesson-2", course_id: "course-1", order_index: 2 }),
    );

    await expect(
      uc.execute({ lessonId: "lesson-1", order_index: 2 }),
    ).rejects.toThrow("Lesson order_index 2 already exists for course course-1");
    expect(lessons.update).not.toHaveBeenCalled();
  });

  it("DeleteLesson deletes lesson and throws when not found", async () => {
    const lessons: LessonRepositoryPort = {
      findById: vi.fn(),
      listByCourseId: vi.fn(),
      findByCourseAndOrder: vi.fn(),
      countByCourseId: vi.fn(),
      findMaxOrderIndexByCourseId: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn().mockResolvedValue(true),
    };

    const uc = new DeleteLessonUseCase(lessons);
    await expect(uc.execute({ lessonId: "lesson-1" })).resolves.toBeUndefined();
    expect(lessons.delete).toHaveBeenCalledWith("lesson-1");

    (lessons.delete as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    await expect(uc.execute({ lessonId: "missing" })).rejects.toThrow(
      "Lesson not found: missing",
    );
  });
});
