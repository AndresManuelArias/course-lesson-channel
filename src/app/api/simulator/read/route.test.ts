import { beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock, getContainerMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
  getContainerMock: vi.fn(),
}));

vi.mock("@/infrastructure/container", () => ({
  getContainer: () => getContainerMock(),
}));

function makeContainer(overrides?: {
  provider?: "local" | "meta";
  cronSecret?: string;
}) {
  return {
    config: {
      whatsapp: {
        provider: overrides?.provider ?? "local",
        meta: {
          verifyToken: "",
          appSecret: "",
          accessToken: "",
          phoneNumberId: "",
          apiVersion: "v20.0",
        },
      },
      cron: { secret: overrides?.cronSecret ?? "test-cron-secret" },
    },
    useCases: {
      markDeliveryRead: {
        execute: executeMock,
      },
    },
  };
}

describe("POST /api/simulator/read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getContainerMock.mockReturnValue(makeContainer());
    executeMock.mockResolvedValue({
      outcome: "MARKED_READ",
      delivery: {
        id: "del-1",
        enrollment_id: "enr-1",
        lesson_id: "les-1",
        viewed_at: new Date("2026-12-21T10:00:00.000Z"),
      },
      enrollment: { id: "enr-1", status: "ACTIVE" },
      changed: true,
      completed: false,
      transitionedToCompleted: false,
    });
  });

  it("marks a delivery as read (local provider, no secret required)", async () => {
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-1" });
    await expect(res.json()).resolves.toMatchObject({
      ok: true,
      outcome: "MARKED_READ",
      deliveryId: "del-1",
      changed: true,
      completed: false,
      transitionedToCompleted: false,
      enrollmentId: "enr-1",
      lessonId: "les-1",
      enrollmentStatus: "ACTIVE",
    });
  });

  it("accepts deliveryId from query param", async () => {
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read?deliveryId=del-q", {
        method: "POST",
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-q" });
  });

  it("returns 404 when delivery does not exist", async () => {
    executeMock.mockResolvedValue({
      outcome: "DELIVERY_NOT_FOUND",
      delivery: null,
      enrollment: null,
      changed: false,
      completed: false,
      transitionedToCompleted: false,
    });
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deliveryId: "missing" }),
      }),
    );

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      ok: false,
      outcome: "DELIVERY_NOT_FOUND",
      deliveryId: "missing",
      changed: false,
    });
  });

  it("returns 200 for idempotent already-read delivery", async () => {
    executeMock.mockResolvedValue({
      outcome: "ALREADY_READ",
      delivery: {
        id: "del-1",
        enrollment_id: "enr-1",
        lesson_id: "les-1",
        viewed_at: new Date("2026-12-21T10:00:00.000Z"),
      },
      enrollment: { id: "enr-1", status: "ACTIVE" },
      changed: false,
      completed: false,
      transitionedToCompleted: false,
    });
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      ok: true,
      outcome: "ALREADY_READ",
      changed: false,
    });
  });

  it("returns 400 when deliveryId is missing", async () => {
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/Missing deliveryId/);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid JSON body", async () => {
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{nope",
      }),
    );

    expect(res.status).toBe(400);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("rejects non-local provider without secret", async () => {
    getContainerMock.mockReturnValue(makeContainer({ provider: "meta" }));
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(401);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("allows non-local provider with valid simulator secret header", async () => {
    getContainerMock.mockReturnValue(
      makeContainer({ provider: "meta", cronSecret: "secret-123" }),
    );
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-simulator-secret": "secret-123",
        },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-1" });
  });

  it("allows non-local provider with valid bearer secret", async () => {
    getContainerMock.mockReturnValue(
      makeContainer({ provider: "meta", cronSecret: "secret-123" }),
    );
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer secret-123",
        },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(200);
  });

  it("rejects non-local provider with wrong secret", async () => {
    getContainerMock.mockReturnValue(
      makeContainer({ provider: "meta", cronSecret: "secret-123" }),
    );
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/simulator/read", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-simulator-secret": "wrong",
        },
        body: JSON.stringify({ deliveryId: "del-1" }),
      }),
    );

    expect(res.status).toBe(401);
    expect(executeMock).not.toHaveBeenCalled();
  });
});
