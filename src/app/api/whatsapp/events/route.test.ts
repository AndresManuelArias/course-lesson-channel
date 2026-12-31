import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock, getContainerMock, findByProviderMessageIdMock, findLatestUnreadSentByUserIdMock, listUsersExecuteMock } = vi.hoisted(
  () => ({
    executeMock: vi.fn(),
    getContainerMock: vi.fn(),
    findByProviderMessageIdMock: vi.fn(),
    findLatestUnreadSentByUserIdMock: vi.fn(),
    listUsersExecuteMock: vi.fn(),
  }),
);

vi.mock("@/infrastructure/container", () => ({
  getContainer: () => getContainerMock(),
}));

function makeContainer(overrides?: {
  verifyToken?: string;
  appSecret?: string;
  provider?: "local" | "meta";
  cronSecret?: string;
}) {
  return {
    config: {
      whatsapp: {
        provider: overrides?.provider ?? "local",
        meta: {
          verifyToken: overrides?.verifyToken ?? "verify-token",
          appSecret: overrides?.appSecret ?? "",
        },
      },
      cron: { secret: overrides?.cronSecret ?? "test-cron-secret" },
    },
    useCases: {
      markDeliveryRead: {
        execute: executeMock,
      },
      listUsers: {
        execute: listUsersExecuteMock,
      },
    },
    deliveryLookup: {
      findByProviderMessageId: findByProviderMessageIdMock,
      findLatestUnreadSentByUserId: findLatestUnreadSentByUserIdMock,
    },
  };
}

function signBody(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

describe("/api/whatsapp/events", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getContainerMock.mockReturnValue(makeContainer());
    executeMock.mockResolvedValue({
      outcome: "MARKED_READ",
      delivery: { id: "del-1" },
      enrollment: null,
      changed: true,
      completed: false,
      transitionedToCompleted: false,
    });
    findByProviderMessageIdMock.mockResolvedValue({ id: "del-1" });
    findLatestUnreadSentByUserIdMock.mockResolvedValue({ id: "del-1" });
    listUsersExecuteMock.mockResolvedValue([{ id: "u-1", whatsapp_phone: "+573001112233" }]);
  });

  describe("GET (Meta webhook verification)", () => {
    it("returns challenge when verify token matches", async () => {
      const { GET } = await import("./route");
      const res = await GET(
        new Request(
          "http://localhost/api/whatsapp/events?hub.mode=subscribe&hub.verify_token=verify-token&hub.challenge=abc123",
        ),
      );

      expect(res.status).toBe(200);
      expect(await res.text()).toBe("abc123");
    });

    it("returns 403 when verify token mismatches", async () => {
      const { GET } = await import("./route");
      const res = await GET(
        new Request(
          "http://localhost/api/whatsapp/events?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123",
        ),
      );

      expect(res.status).toBe(403);
    });

    it("returns 403 when verify token is not configured", async () => {
      getContainerMock.mockReturnValue(makeContainer({ verifyToken: "" }));
      const { GET } = await import("./route");
      const res = await GET(
        new Request(
          "http://localhost/api/whatsapp/events?hub.mode=subscribe&hub.verify_token=verify-token&hub.challenge=abc123",
        ),
      );

      expect(res.status).toBe(403);
    });

    it("returns 200 ok when no hub params (health/no-op)", async () => {
      const { GET } = await import("./route");
      const res = await GET(new Request("http://localhost/api/whatsapp/events"));

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ ok: true });
    });
  });

  describe("POST (read events)", () => {
    it("marks delivery read for local simulator payload {deliveryId}", async () => {
      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deliveryId: "del-1" }),
        }),
      );

      expect(res.status).toBe(200);
      expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-1" });
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        received: 1,
        processed: 1,
        marked: 1,
      });
    });

    it("marks delivery read for local payload {type:'read', deliveryId}", async () => {
      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "read", deliveryId: "del-2" }),
        }),
      );

      expect(res.status).toBe(200);
      expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-2" });
    });

    it("resolves Meta read status webhook by provider message id", async () => {
      findByProviderMessageIdMock.mockResolvedValue({ id: "del-meta-1" });
      executeMock.mockResolvedValue({
        outcome: "MARKED_READ",
        delivery: { id: "del-meta-1" },
        enrollment: null,
        changed: true,
        completed: false,
        transitionedToCompleted: false,
      });

      const { POST } = await import("./route");
      const payload = {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                value: {
                  messaging_product: "whatsapp",
                  statuses: [
                    { id: "wamid.ABC123", status: "read", timestamp: "1730000000" },
                  ],
                },
              },
            ],
          },
        ],
      };

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );

      expect(res.status).toBe(200);
      expect(findByProviderMessageIdMock).toHaveBeenCalledWith("wamid.ABC123");
      expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-meta-1" });
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        received: 1,
        processed: 1,
        marked: 1,
      });
    });

    it("ignores non-read Meta statuses (safe no-op, 200)", async () => {
      const { POST } = await import("./route");
      const payload = {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                value: {
                  statuses: [{ id: "wamid.ABC123", status: "delivered" }],
                },
              },
            ],
          },
        ],
      };

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );

      expect(res.status).toBe(200);
      expect(findByProviderMessageIdMock).not.toHaveBeenCalled();
      expect(executeMock).not.toHaveBeenCalled();
      await expect(res.json()).resolves.toMatchObject({ ok: true, received: 0, processed: 0 });
    });

    it("is idempotent for duplicate/already-read events (returns 200)", async () => {
      executeMock.mockResolvedValue({
        outcome: "ALREADY_READ",
        delivery: { id: "del-1" },
        enrollment: null,
        changed: false,
        completed: false,
        transitionedToCompleted: false,
      });

      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deliveryId: "del-1" }),
        }),
      );

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        processed: 1,
        marked: 0,
        alreadyRead: 1,
      });
    });

    it("returns 200 when provider message id is unknown (no crash)", async () => {
      findByProviderMessageIdMock.mockResolvedValue(null);

      const { POST } = await import("./route");
      const payload = {
        entry: [{ changes: [{ value: { statuses: [{ id: "wamid.unknown", status: "read" }] } }] }],
      };
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );

      expect(res.status).toBe(200);
      expect(executeMock).not.toHaveBeenCalled();
      await expect(res.json()).resolves.toMatchObject({
        ok: true,
        received: 1,
        processed: 1,
        notFound: 1,
      });
    });

    it("returns 400 for invalid JSON", async () => {
      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{not-json",
        }),
      );

      expect(res.status).toBe(400);
      expect(executeMock).not.toHaveBeenCalled();
    });

    it("rejects invalid Meta signature when app secret is configured", async () => {
      getContainerMock.mockReturnValue(makeContainer({ appSecret: "app-secret" }));
      const { POST } = await import("./route");
      const body = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [{ changes: [{ value: { statuses: [{ id: "wamid.ABC123", status: "read" }] } }] }],
      });

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": "sha256=bad",
          },
          body,
        }),
      );

      expect(res.status).toBe(401);
      expect(executeMock).not.toHaveBeenCalled();
    });

    it("rejects non-local local-style payload without shared secret", async () => {
      getContainerMock.mockReturnValue(
        makeContainer({ provider: "meta", cronSecret: "secret-123" }),
      );
      const { POST } = await import("./route");

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deliveryId: "del-1" }),
        }),
      );

      expect(res.status).toBe(401);
      expect(executeMock).not.toHaveBeenCalled();
    });

    it("accepts non-local local-style payload with valid shared secret", async () => {
      getContainerMock.mockReturnValue(
        makeContainer({ provider: "meta", cronSecret: "secret-123" }),
      );
      const { POST } = await import("./route");

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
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

    it("accepts valid Meta signature when app secret is configured", async () => {
      getContainerMock.mockReturnValue(makeContainer({ appSecret: "app-secret" }));
      findByProviderMessageIdMock.mockResolvedValue({ id: "del-signed" });
      executeMock.mockResolvedValue({
        outcome: "MARKED_READ",
        delivery: { id: "del-signed" },
        enrollment: null,
        changed: true,
        completed: false,
        transitionedToCompleted: false,
      });

      const { POST } = await import("./route");
      const body = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [{ changes: [{ value: { statuses: [{ id: "wamid.SIGNED", status: "read" }] } }] }],
      });

      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hub-signature-256": signBody(body, "app-secret"),
          },
          body,
        }),
      );

      expect(res.status).toBe(200);
      expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-signed" });
    });

    it("marks delivery as read when Meta inbound message is received (reply-as-read)", async () => {
      getContainerMock.mockReturnValue(makeContainer({ appSecret: "" }));
      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            object: "whatsapp_business_account",
            entry: [
              {
                changes: [
                  {
                    value: {
                      messages: [{ id: "wamid.in1", from: "573001112233", type: "text", text: { body: "listo" } }],
                    },
                  },
                ],
              },
            ],
          }),
        }),
      );

      expect(res.status).toBe(200);
      expect(listUsersExecuteMock).toHaveBeenCalled();
      expect(findLatestUnreadSentByUserIdMock).toHaveBeenCalledWith("u-1");
      expect(executeMock).toHaveBeenCalledWith({
        deliveryId: "del-1",
        readSource: "USER_REPLY",
        readNote: "Marked as read from inbound WhatsApp reply (Meta webhook)",
      });
    });

    it("allows local simulator payload without signature when no app secret configured", async () => {
      getContainerMock.mockReturnValue(makeContainer({ appSecret: "" }));
      const { POST } = await import("./route");
      const res = await POST(
        new Request("http://localhost/api/whatsapp/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deliveryId: "del-local" }),
        }),
      );

      expect(res.status).toBe(200);
      expect(executeMock).toHaveBeenCalledWith({ deliveryId: "del-local" });
    });
  });
});

describe("normalizeReadEvents", () => {
  it("normalizes Meta read statuses and ignores non-read", async () => {
    const { normalizeReadEvents } = await import("./route");
    const events = normalizeReadEvents({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: "wamid.1", status: "delivered" },
                  { id: "wamid.2", status: "read" },
                  { id: "wamid.2", status: "read" },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(events).toEqual([{ kind: "providerMessageId", providerMessageId: "wamid.2" }]);
  });

  it("normalizes local deliveryId payload", async () => {
    const { normalizeReadEvents } = await import("./route");
    expect(normalizeReadEvents({ type: "read", deliveryId: "del-1" })).toEqual([
      { kind: "deliveryId", deliveryId: "del-1" },
    ]);
  });

  it("normalizes Meta inbound messages as inboundUserMessage events", async () => {
    const { normalizeReadEvents } = await import("./route");
    const events = normalizeReadEvents({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  { id: "wamid.msg1", from: "573001112233", type: "text", text: { body: "hola" } },
                  { id: "wamid.msg2", from: "573001112233", type: "reaction" },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(events).toEqual([
      { kind: "inboundUserMessage", phone: "573001112233", messageId: "wamid.msg1" },
    ]);
  });
});
