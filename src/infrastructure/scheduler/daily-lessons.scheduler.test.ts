import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getSchedulerBaseUrl,
  isInternalCronDisabled,
  startDailyLessonsScheduler,
} from "./daily-lessons.scheduler";

const GLOBAL_KEY = "__dailyLessonsCronStarted__" as const;
type GlobalWithScheduler = typeof globalThis & { [GLOBAL_KEY]?: boolean };

function resetSchedulerGlobal() {
  delete (globalThis as GlobalWithScheduler)[GLOBAL_KEY];
}

describe("daily-lessons.scheduler runtime config", () => {
  afterEach(() => {
    resetSchedulerGlobal();
    vi.restoreAllMocks();
  });

  it("defaults base URL to 127.0.0.1:3000 (web-safe)", () => {
    expect(getSchedulerBaseUrl({} as NodeJS.ProcessEnv)).toBe("http://127.0.0.1:3000");
  });

  it("uses HOST and PORT when APP_BASE_URL is not set", () => {
    expect(
      getSchedulerBaseUrl({ HOST: "0.0.0.0", PORT: "4010" } as unknown as NodeJS.ProcessEnv),
    ).toBe("http://0.0.0.0:4010");
  });

  it("prefers APP_BASE_URL and strips trailing slash", () => {
    expect(
      getSchedulerBaseUrl({
        APP_BASE_URL: "http://localhost:9999/",
        HOST: "0.0.0.0",
        PORT: "4010",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe("http://localhost:9999");
  });

  it("detects DISABLE_INTERNAL_CRON boolean values", () => {
    expect(isInternalCronDisabled({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isInternalCronDisabled({ DISABLE_INTERNAL_CRON: "false" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isInternalCronDisabled({ DISABLE_INTERNAL_CRON: "0" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isInternalCronDisabled({ DISABLE_INTERNAL_CRON: "true" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(isInternalCronDisabled({ DISABLE_INTERNAL_CRON: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
  });

  it("skips scheduler start when DISABLE_INTERNAL_CRON is true", () => {
    const prev = process.env.DISABLE_INTERNAL_CRON;
    process.env.DISABLE_INTERNAL_CRON = "true";
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    try {
      startDailyLessonsScheduler();
      expect(info).toHaveBeenCalledWith("[cron-scheduler] disabled by DISABLE_INTERNAL_CRON");
      expect((globalThis as GlobalWithScheduler)[GLOBAL_KEY]).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.DISABLE_INTERNAL_CRON;
      else process.env.DISABLE_INTERNAL_CRON = prev;
    }
  });
});
