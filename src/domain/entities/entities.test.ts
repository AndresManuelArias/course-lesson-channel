import { describe, expect, it } from "vitest";

import {
  EnrollmentStatus,
  LessonContentType,
  LessonDeliveryStatus,
} from "./index";
import type {
  Course,
  Enrollment,
  Lesson,
  LessonDelivery,
  User,
} from "./index";

describe("domain entities (model smoke)", () => {
  it("exposes enrollment statuses used by cron/read-gate rules", () => {
    expect(EnrollmentStatus.ACTIVE).toBe("ACTIVE");
    expect(EnrollmentStatus.COMPLETED).toBe("COMPLETED");
  });

  it("exposes lesson content types (audio/video/link)", () => {
    expect(LessonContentType.AUDIO).toBe("audio");
    expect(LessonContentType.VIDEO).toBe("video");
    expect(LessonContentType.LINK).toBe("link");
  });

  it("exposes delivery statuses (SENT/DELIVERED and FAILED for failures)", () => {
    expect(LessonDeliveryStatus.SENT).toBe("SENT");
    expect(LessonDeliveryStatus.DELIVERED).toBe("DELIVERED");
    expect(LessonDeliveryStatus.FAILED).toBe("FAILED");
  });

  it("accepts shapes matching the data model", () => {
    const user: User = {
      id: "usr_1",
      name: "Ada",
      whatsapp_phone: "+573001112233",
      timezone: "America/Bogota",
      opted_in: true,
      is_active: true,
      created_at: new Date("2026-01-01T00:00:00Z"),
    };

    const course: Course = {
      id: "crs_1",
      title: "Curso Bíblico",
      description: "Intro",
      send_time_local: "08:00",
      is_published: true,
      created_at: new Date("2026-01-01T00:00:00Z"),
      updated_at: new Date("2026-01-01T00:00:00Z"),
    };

    const lesson: Lesson = {
      id: "les_1",
      course_id: course.id,
      order_index: 1,
      title: "Día 1",
      content_type: LessonContentType.AUDIO,
      media_url: "https://example.com/a.mp3",
      external_url: null,
      caption: "Bienvenida",
      created_at: new Date("2026-01-01T00:00:00Z"),
    };

    const enrollment: Enrollment = {
      id: "enr_1",
      user_id: user.id,
      course_id: course.id,
      current_order_index: 1,
      status: EnrollmentStatus.ACTIVE,
      last_sent_at: null,
      created_at: new Date("2026-01-01T00:00:00Z"),
    };

    const delivery: LessonDelivery = {
      id: "del_1",
      user_id: user.id,
      enrollment_id: enrollment.id,
      lesson_id: lesson.id,
      scheduled_for_date: "2026-01-02",
      status: LessonDeliveryStatus.SENT,
      sent_at: new Date("2026-01-02T13:00:00Z"),
      viewed_at: null,
  read_source: null,
  read_note: null,
      provider_message_id: "wamid-1",
      error_message: null,
      created_at: new Date("2026-01-02T13:00:00Z"),
    };

    // Runtime sanity: objects are constructable and carry the expected discriminants.
    expect(user.whatsapp_phone).toBe("+573001112233");
    expect(course.is_published).toBe(true);
    expect(lesson.order_index).toBe(1);
    expect(enrollment.status).toBe("ACTIVE");
    expect(delivery.scheduled_for_date).toBe("2026-01-02");
  });
});
