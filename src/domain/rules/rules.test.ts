import { describe, expect, it } from "vitest";

import { EnrollmentStatus, LessonDeliveryStatus } from "../entities";
import type { LessonDelivery } from "../entities";
import {
  completeEnrollment,
  getTargetOrder,
  isEnrollmentActive,
  isLastLesson,
  isReadGateSatisfied,
  isSuccessfulDeliveryStatus,
  markDeliveryRead,
  shouldCompleteAfterRead,
  shouldCompleteForMissingLesson,
  shouldSkipDuplicateSend,
} from "./index";

describe("domain rules", () => {
  describe("eligibility", () => {
    it("treats only ACTIVE enrollments as active", () => {
      expect(isEnrollmentActive({ status: EnrollmentStatus.ACTIVE })).toBe(true);
      expect(isEnrollmentActive({ status: EnrollmentStatus.COMPLETED })).toBe(
        false,
      );
    });

    it("uses current_order_index as the cron target order", () => {
      expect(getTargetOrder({ current_order_index: 1 })).toBe(1);
      expect(getTargetOrder({ current_order_index: 3 })).toBe(3);
    });
  });

  describe("read-gate (HU-06)", () => {
    it("allows the first lesson (no previous lesson to gate on)", () => {
      expect(isReadGateSatisfied(1, null)).toBe(true);
    });

    it("blocks when target_order > 1 and previous delivery is missing", () => {
      expect(isReadGateSatisfied(2, null)).toBe(false);
    });

    it("blocks when previous delivery exists but viewed_at is null", () => {
      const previous: Pick<LessonDelivery, "viewed_at"> = { viewed_at: null };
      expect(isReadGateSatisfied(2, previous)).toBe(false);
    });

    it("allows when previous delivery was viewed", () => {
      const previous: Pick<LessonDelivery, "viewed_at"> = {
        viewed_at: new Date("2026-01-02T15:00:00Z"),
      };
      expect(isReadGateSatisfied(2, previous)).toBe(true);
    });

    it("applies the gate for any order after the first", () => {
      const viewed: Pick<LessonDelivery, "viewed_at"> = {
        viewed_at: new Date("2026-01-02T15:00:00Z"),
      };
      expect(isReadGateSatisfied(5, viewed)).toBe(true);
      expect(isReadGateSatisfied(5, null)).toBe(false);
    });
  });

  describe("send idempotency (HU-08)", () => {
    it("treats SENT and DELIVERED as successful delivery statuses", () => {
      expect(isSuccessfulDeliveryStatus(LessonDeliveryStatus.SENT)).toBe(true);
      expect(isSuccessfulDeliveryStatus(LessonDeliveryStatus.DELIVERED)).toBe(
        true,
      );
      expect(isSuccessfulDeliveryStatus(LessonDeliveryStatus.FAILED)).toBe(
        false,
      );
    });

    it("does not skip when there is no existing delivery for the key", () => {
      expect(shouldSkipDuplicateSend(null)).toBe(false);
    });

    it("skips when an existing delivery is already SENT", () => {
      expect(
        shouldSkipDuplicateSend({ status: LessonDeliveryStatus.SENT }),
      ).toBe(true);
    });

    it("skips when an existing delivery is already DELIVERED", () => {
      expect(
        shouldSkipDuplicateSend({ status: LessonDeliveryStatus.DELIVERED }),
      ).toBe(true);
    });

    it("does not skip a FAILED delivery (allows retry, not a successful send)", () => {
      expect(
        shouldSkipDuplicateSend({ status: LessonDeliveryStatus.FAILED }),
      ).toBe(false);
    });
  });

  describe("read-event idempotency (HU-10)", () => {
    it("sets viewed_at when it was null", () => {
      const now = new Date("2026-01-03T10:00:00Z");
      const result = markDeliveryRead(null, now);

      expect(result).toEqual({ viewed_at: now, changed: true });
    });

    it("does not overwrite viewed_at when already set (idempotent)", () => {
      const original = new Date("2026-01-03T10:00:00Z");
      const later = new Date("2026-01-04T10:00:00Z");
      const result = markDeliveryRead(original, later);

      expect(result).toEqual({ viewed_at: original, changed: false });
      expect(result.viewed_at).toBe(original);
    });
  });

  describe("completion", () => {
    it("completes enrollment when target lesson does not exist (cron step 1)", () => {
      expect(shouldCompleteForMissingLesson(null)).toBe(true);
      expect(shouldCompleteForMissingLesson({ id: "les_1" })).toBe(false);
    });

    it("detects the last lesson by order_index and total lessons", () => {
      expect(isLastLesson(1, 1)).toBe(true);
      expect(isLastLesson(3, 3)).toBe(true);
      expect(isLastLesson(2, 3)).toBe(false);
      expect(isLastLesson(1, 3)).toBe(false);
    });

    it("does not treat any lesson as last when total is invalid", () => {
      expect(isLastLesson(1, 0)).toBe(false);
      expect(isLastLesson(0, 0)).toBe(false);
    });

    it("completes enrollment after reading the last lesson (HU-07)", () => {
      expect(shouldCompleteAfterRead(5, 5)).toBe(true);
      expect(shouldCompleteAfterRead(4, 5)).toBe(false);
    });

    it("returns a completed enrollment without mutating the input", () => {
      const enrollment = {
        id: "enr_1",
        status: EnrollmentStatus.ACTIVE,
        current_order_index: 5,
      };
      const completed = completeEnrollment(enrollment);

      expect(completed.status).toBe(EnrollmentStatus.COMPLETED);
      expect(completed.id).toBe("enr_1");
      expect(completed.current_order_index).toBe(5);
      expect(enrollment.status).toBe(EnrollmentStatus.ACTIVE);
    });
  });
});
