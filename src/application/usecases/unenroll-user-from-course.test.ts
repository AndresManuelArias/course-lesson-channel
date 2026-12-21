import { describe, expect, it, vi } from "vitest";

import { EnrollmentStatus } from "@/domain/entities";
import type { Enrollment } from "@/domain/entities";
import type { EnrollmentRepositoryPort } from "@/application/ports/out";
import { UnenrollUserFromCourseUseCase } from "./unenroll-user-from-course";

const makeEnrollment = (overrides: Partial<Enrollment> = {}): Enrollment => ({
  id: "enr-1",
  user_id: "user-1",
  course_id: "course-1",
  current_order_index: 1,
  status: EnrollmentStatus.ACTIVE,
  last_sent_at: null,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

function makeRepo(
  overrides: Partial<EnrollmentRepositoryPort> = {},
): EnrollmentRepositoryPort {
  return {
    findById: vi.fn(),
    findByUserAndCourse: vi.fn(),
    list: vi.fn(),
    listByUserId: vi.fn(),
    listByCourseId: vi.fn(),
    listActive: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteById: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

describe("UnenrollUserFromCourseUseCase", () => {
  it("deletes an enrollment by enrollmentId", async () => {
    const enrollments = makeRepo({ deleteById: vi.fn().mockResolvedValue(true) });
    const uc = new UnenrollUserFromCourseUseCase(enrollments);

    await expect(uc.execute({ enrollmentId: "enr-1" })).resolves.toBeUndefined();

    expect(enrollments.deleteById).toHaveBeenCalledWith("enr-1");
    expect(enrollments.findByUserAndCourse).not.toHaveBeenCalled();
  });

  it("deletes an enrollment by userId+courseId", async () => {
    const enrollments = makeRepo({
      findByUserAndCourse: vi.fn().mockResolvedValue(makeEnrollment({ id: "enr-9" })),
      deleteById: vi.fn().mockResolvedValue(true),
    });
    const uc = new UnenrollUserFromCourseUseCase(enrollments);

    await uc.execute({ userId: "user-1", courseId: "course-1" });

    expect(enrollments.findByUserAndCourse).toHaveBeenCalledWith("user-1", "course-1");
    expect(enrollments.deleteById).toHaveBeenCalledWith("enr-9");
  });

  it("throws a clear error when enrollmentId does not exist", async () => {
    const enrollments = makeRepo({ deleteById: vi.fn().mockResolvedValue(false) });
    const uc = new UnenrollUserFromCourseUseCase(enrollments);

    await expect(uc.execute({ enrollmentId: "missing" })).rejects.toThrow(
      "Enrollment not found: missing",
    );
  });

  it("throws a clear error when userId+courseId enrollment does not exist", async () => {
    const enrollments = makeRepo({
      findByUserAndCourse: vi.fn().mockResolvedValue(null),
    });
    const uc = new UnenrollUserFromCourseUseCase(enrollments);

    await expect(
      uc.execute({ userId: "user-1", courseId: "course-2" }),
    ).rejects.toThrow("Enrollment not found for user user-1 and course course-2");
    expect(enrollments.deleteById).not.toHaveBeenCalled();
  });

  it("throws when no identifier is provided", async () => {
    const enrollments = makeRepo();
    const uc = new UnenrollUserFromCourseUseCase(enrollments);

    await expect(uc.execute({})).rejects.toThrow(
      "enrollmentId or (userId and courseId) is required to unenroll",
    );
  });
});
