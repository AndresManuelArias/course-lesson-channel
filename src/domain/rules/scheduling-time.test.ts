import { describe, expect, it } from "vitest";

import { getLocalDateTimeParts, isValidTimeZone } from "./scheduling-time";

describe("scheduling-time rules", () => {
  describe("getLocalDateTimeParts", () => {
    it("formats local date and HH:mm in the given IANA timezone", () => {
      // 2026-02-01T12:00:00Z is 07:00 in America/Bogota (UTC-5, no DST)
      const parts = getLocalDateTimeParts(
        new Date("2026-02-01T12:00:00Z"),
        "America/Bogota",
      );

      expect(parts).toEqual({ date: "2026-02-01", time: "07:00" });
    });

    it("uses the user's timezone (not UTC) and preserves day boundary", () => {
      // 2026-02-01T02:00:00Z is 2026-01-31 21:00 in America/Bogota
      const parts = getLocalDateTimeParts(
        new Date("2026-02-01T02:00:00Z"),
        "America/Bogota",
      );

      expect(parts).toEqual({ date: "2026-01-31", time: "21:00" });
    });

    it("returns UTC date/time when timezone is UTC", () => {
      const parts = getLocalDateTimeParts(
        new Date("2026-06-15T09:05:00Z"),
        "UTC",
      );

      expect(parts).toEqual({ date: "2026-06-15", time: "09:05" });
    });

    it("supports half-hour offset timezones deterministically", () => {
      // Asia/Kolkata is UTC+5:30, no DST
      const parts = getLocalDateTimeParts(
        new Date("2026-02-01T00:30:00Z"),
        "Asia/Kolkata",
      );

      expect(parts).toEqual({ date: "2026-02-01", time: "06:00" });
    });

    it("throws for an invalid timezone", () => {
      expect(() =>
        getLocalDateTimeParts(new Date("2026-02-01T12:00:00Z"), "Mars/Olympus"),
      ).toThrow();
    });
  });

  describe("isValidTimeZone", () => {
    it("accepts valid IANA timezones", () => {
      expect(isValidTimeZone("America/Bogota")).toBe(true);
      expect(isValidTimeZone("UTC")).toBe(true);
      expect(isValidTimeZone("Europe/Madrid")).toBe(true);
    });

    it("rejects invalid timezone identifiers", () => {
      expect(isValidTimeZone("Mars/Olympus")).toBe(false);
      expect(isValidTimeZone("")).toBe(false);
      expect(isValidTimeZone("Not/AZone")).toBe(false);
    });
  });
});
