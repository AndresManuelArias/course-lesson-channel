import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock, getContainerMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
  getContainerMock: vi.fn(),
}));

vi.mock("@/infrastructure/container", () => ({
  getContainer: () => getContainerMock(),
}));

function makeContainer(secret = "test-cron-secret") {
  return {
    config: { cron: { secret } },
    useCases: {
      runDailyLessonsCron: {
        execute: executeMock,
      },
    },
  };
}

describe("GET/POST /api/cron/daily-lessons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getContainerMock.mockReturnValue(makeContainer());
    executeMock.mockResolvedValue({
      scheduledForDate: "2026-12-21",
      processed: 1,
      sent: 1,
      skipped: 0,
      completed: 0,
      failed: 0,
      results: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 401 when cron secret is missing or invalid", async () => {
    const { GET } = await import("./route");

    const missing = await GET(
      new Request("http://localhost/api/cron/daily-lessons"),
    );
    expect(missing.status).toBe(401);

    const wrong = await GET(
      new Request("http://localhost/api/cron/daily-lessons", {
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );
    expect(wrong.status).toBe(401);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid scheduled date", async () => {
    const { GET } = await import("./route");

    const res = await GET(
      new Request("http://localhost/api/cron/daily-lessons?date=2026-02-30", {
        headers: { authorization: "Bearer test-cron-secret" },
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/Invalid scheduledForDate/);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("invokes RunDailyLessonsCron with provided date and returns summary", async () => {
    const { GET } = await import("./route");

    const res = await GET(
      new Request("http://localhost/api/cron/daily-lessons?date=2026-12-21", {
        headers: { "x-cron-secret": "test-cron-secret" },
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ scheduledForDate: "2026-12-21", dueNow: false, catchUp: false });
    await expect(res.json()).resolves.toMatchObject({
      scheduledForDate: "2026-12-21",
      processed: 1,
      sent: 1,
    });
  });

  it("defaults to current UTC date when date is omitted (POST with no JSON body)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T23:15:00.000Z"));
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/cron/daily-lessons", {
        method: "POST",
        headers: {
          authorization: "Bearer test-cron-secret",
        },
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ scheduledForDate: "2026-12-21", dueNow: false, catchUp: false });
  });

  it("accepts scheduledForDate in POST JSON body", async () => {
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/cron/daily-lessons", {
        method: "POST",
        headers: {
          authorization: "Bearer test-cron-secret",
          "content-type": "application/json",
        },
        body: JSON.stringify({ scheduledForDate: "2026-12-25" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ scheduledForDate: "2026-12-25", dueNow: false, catchUp: false });
  });

  it("returns 400 for POST JSON body with missing/malformed date shape", async () => {
    const { POST } = await import("./route");
    const headers = {
      authorization: "Bearer test-cron-secret",
      "content-type": "application/json",
    };

    const cases = [
      JSON.stringify([]),
      JSON.stringify("x"),
      JSON.stringify({ foo: "bar" }),
      JSON.stringify({}),
      JSON.stringify({ scheduledForDate: 123 }),
    ];

    for (const body of cases) {
      executeMock.mockClear();
      const res = await POST(
        new Request("http://localhost/api/cron/daily-lessons", {
          method: "POST",
          headers,
          body,
        }),
      );
      expect(res.status).toBe(400);
      expect(executeMock).not.toHaveBeenCalled();
    }
  });
});
