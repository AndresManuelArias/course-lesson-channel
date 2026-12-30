import { afterEach, describe, expect, it, vi } from "vitest";

import { LessonContentType } from "@/domain/entities";
import type { WhatsAppLessonMessage } from "@/application/ports/out";

import {
  MetaCloudAdapter,
  buildLessonText,
  buildMetaMessagePayload,
  normalizeWhatsAppRecipient,
} from "./meta-cloud-adapter";

const config = {
  accessToken: "test-access-token",
  phoneNumberId: "1234567890",
  apiVersion: "v20.0",
};

const baseMessage: WhatsAppLessonMessage = {
  toPhone: "+5215512345678",
  lessonTitle: "Lección 1",
  contentType: LessonContentType.LINK,
  mediaUrl: null,
  externalUrl: "https://example.com/leccion-1",
  caption: "Reflexión del día",
};

function mockFetchResponse(body: unknown, init?: { ok?: boolean; status?: number; statusText?: string }) {
  const ok = init?.ok ?? true;
  const status = init?.status ?? (ok ? 200 : 400);
  const statusText = init?.statusText ?? (ok ? "OK" : "Bad Request");
  return {
    ok,
    status,
    statusText,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("normalizeWhatsAppRecipient", () => {
  it("strips leading + and formatting chars", () => {
    expect(normalizeWhatsAppRecipient("+52 155 1234 5678")).toBe("5215512345678");
    expect(normalizeWhatsAppRecipient("+1 (555) 123-4567")).toBe("15551234567");
  });
});

describe("buildLessonText", () => {
  it("includes title, caption and url for link lessons", () => {
    expect(buildLessonText(baseMessage)).toBe(
      "Lección 1\n\nReflexión del día\n\nhttps://example.com/leccion-1",
    );
  });

  it("does not duplicate caption when same as title", () => {
    expect(
      buildLessonText({ ...baseMessage, caption: "Lección 1" }),
    ).toBe("Lección 1\n\nhttps://example.com/leccion-1");
  });

  it("does not include file/media URL for non-link lessons", () => {
    expect(
      buildLessonText({
        ...baseMessage,
        contentType: LessonContentType.VIDEO,
        mediaUrl: "/uploads/lessons/secret-video.mp4",
        externalUrl: null,
        caption: "Mira esto",
      }),
    ).toBe("Lección 1\n\nMira esto");
  });
});

describe("buildMetaMessagePayload", () => {
  it("maps a link lesson to a text message with preview_url", () => {
    expect(buildMetaMessagePayload(baseMessage)).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "text",
      text: {
        body: "Lección 1\n\nReflexión del día\n\nhttps://example.com/leccion-1",
        preview_url: true,
      },
    });
  });

  it("maps an audio lesson to an audio message", () => {
    const msg: WhatsAppLessonMessage = {
      ...baseMessage,
      contentType: LessonContentType.AUDIO,
      mediaUrl: "https://cdn.example.com/audio-1.mp3",
      externalUrl: null,
    };
    expect(buildMetaMessagePayload(msg)).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "audio",
      audio: { link: "https://cdn.example.com/audio-1.mp3" },
    });
  });

  it("maps a video lesson to a video message with caption (without exposing file URL in text)", () => {
    const msg: WhatsAppLessonMessage = {
      ...baseMessage,
      contentType: LessonContentType.VIDEO,
      mediaUrl: "https://cdn.example.com/video-1.mp4",
      externalUrl: null,
      caption: "Mira esto",
    };
    expect(buildMetaMessagePayload(msg)).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "video",
      video: {
        link: "https://cdn.example.com/video-1.mp4",
        caption: "Lección 1\n\nMira esto",
      },
    });
  });

  it("maps an image lesson to an image message with caption (without file URL)", () => {
    const msg: WhatsAppLessonMessage = {
      ...baseMessage,
      contentType: LessonContentType.IMAGE,
      mediaUrl: "/uploads/lessons/photo.jpg",
      externalUrl: null,
      caption: "Foto",
    };
    expect(buildMetaMessagePayload(msg)).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "image",
      image: {
        link: "/uploads/lessons/photo.jpg",
        caption: "Lección 1\n\nFoto",
      },
    });
  });

  it("maps a document lesson to a document message with caption (without file URL)", () => {
    const msg: WhatsAppLessonMessage = {
      ...baseMessage,
      contentType: LessonContentType.DOCUMENT,
      mediaUrl: "/uploads/lessons/doc.pdf",
      externalUrl: null,
      caption: "Documento",
    };
    expect(buildMetaMessagePayload(msg)).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "document",
      document: {
        link: "/uploads/lessons/doc.pdf",
        caption: "Lección 1\n\nDocumento",
      },
    });
  });

  it("falls back to text when media lesson has no mediaUrl", () => {
    const msg: WhatsAppLessonMessage = {
      ...baseMessage,
      contentType: LessonContentType.AUDIO,
      mediaUrl: null,
      externalUrl: "https://example.com/fallback",
    };
    const payload = buildMetaMessagePayload(msg);
    expect(payload.type).toBe("text");
  });
});

describe("MetaCloudAdapter", () => {
  it("POSTs to Meta Graph API and returns provider message id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockFetchResponse({ messages: [{ id: "wamid.HBgNMTIz" }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new MetaCloudAdapter(config);
    const result = await adapter.sendLessonMessage(baseMessage);

    expect(result).toEqual({
      providerMessageId: "wamid.HBgNMTIz",
      providerStatus: "sent",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://graph.facebook.com/v20.0/1234567890/messages",
    );
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: "Bearer test-access-token",
      "Content-Type": "application/json",
    });

    const sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sentBody.messaging_product).toBe("whatsapp");
    expect(sentBody.to).toBe("5215512345678");
    expect(sentBody.type).toBe("text");
  });

  it("throws a clear error on non-ok Meta response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockFetchResponse(
        {
          error: {
            message: "Invalid OAuth access token.",
            type: "OAuthException",
            code: 190,
            fbtrace_id: "ABC123",
          },
        },
        { ok: false, status: 401, statusText: "Unauthorized" },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new MetaCloudAdapter(config);

    await expect(adapter.sendLessonMessage(baseMessage)).rejects.toThrow(
      /Meta WhatsApp API error \(401 Unauthorized\)/,
    );
    await expect(adapter.sendLessonMessage(baseMessage)).rejects.toThrow(
      /Invalid OAuth access token\./,
    );
  });

  it("throws when Meta response is ok but missing message id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockFetchResponse({ messages: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new MetaCloudAdapter(config);

    await expect(adapter.sendLessonMessage(baseMessage)).rejects.toThrow(
      /missing messages\[0\]\.id/,
    );
  });

  it("sends lesson text then audio payload for audio lessons (audio has no caption support)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockFetchResponse({ messages: [{ id: "wamid.text" }] }))
      .mockResolvedValueOnce(mockFetchResponse({ messages: [{ id: "wamid.audio" }] }));
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new MetaCloudAdapter(config);
    const result = await adapter.sendLessonMessage({
      ...baseMessage,
      contentType: LessonContentType.AUDIO,
      mediaUrl: "https://cdn.example.com/audio.mp3",
      externalUrl: null,
      caption: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const textBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(textBody).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "text",
      text: { body: "Lección 1", preview_url: false },
    });

    const audioBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
    expect(audioBody).toEqual({
      messaging_product: "whatsapp",
      to: "5215512345678",
      type: "audio",
      audio: { link: "https://cdn.example.com/audio.mp3" },
    });

    // Provider message id tracks the main media message.
    expect(result).toEqual({ providerMessageId: "wamid.audio", providerStatus: "sent" });
  });

  it("passes an abort signal and propagates timeout errors (so caller can mark FAILED)", async () => {
    const timeoutError = new DOMException(
      "The operation was aborted due to timeout",
      "TimeoutError",
    );
    const fetchMock = vi.fn().mockRejectedValue(timeoutError);
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new MetaCloudAdapter({ ...config, timeoutMs: 50 });

    await expect(adapter.sendLessonMessage(baseMessage)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});
