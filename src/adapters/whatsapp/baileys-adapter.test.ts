import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { WhatsAppLessonMessage } from "@/application/ports/out";
import {
  buildBaileysMessagePayload,
  getLocalLessonMediaPath,
  normalizeBaileysRecipient,
} from "./baileys-adapter";

const baseMessage: WhatsAppLessonMessage = {
  toPhone: "+57 300 111 2233",
  lessonTitle: "Lección diaria",
  contentType: "link",
  mediaUrl: null,
  externalUrl: "https://example.com/lesson",
  caption: null,
};

describe("normalizeBaileysRecipient", () => {
  it("normalizes an international phone number to digits", () => {
    expect(normalizeBaileysRecipient("+57 (300) 111-2233")).toBe(
      "573001112233",
    );
  });

  it("rejects phone numbers outside international length limits", () => {
    expect(() => normalizeBaileysRecipient("12345")).toThrow(
      /valid international phone number/,
    );
    expect(() => normalizeBaileysRecipient("1234567890123456")).toThrow(
      /valid international phone number/,
    );
    expect(() => normalizeBaileysRecipient("+57abc3001112233")).toThrow(
      /valid international phone number/,
    );
  });
});

describe("buildBaileysMessagePayload", () => {
  it("sends audio lessons as audio media", () => {
    const payload = buildBaileysMessagePayload({
      ...baseMessage,
      contentType: "audio",
      mediaUrl: "https://example.com/lesson.ogg",
    });

    expect(payload).toEqual({
      audio: { url: "https://example.com/lesson.ogg" },
      mimetype: "audio/ogg; codecs=opus",
    });
  });

  it("adds lesson text as the video caption (without exposing file/URL in text)", () => {
    const payload = buildBaileysMessagePayload({
      ...baseMessage,
      contentType: "video",
      mediaUrl: "https://example.com/lesson.mp4",
    });

    expect(payload).toEqual({
      video: { url: "https://example.com/lesson.mp4" },
      mimetype: "video/mp4",
      caption: "Lección diaria",
    });
  });

  it("sends links and unsupported media types as text", () => {
    expect(buildBaileysMessagePayload(baseMessage)).toEqual({
      text: "Lección diaria\n\nhttps://example.com/lesson",
    });
  });

  it("rejects an empty lesson payload", () => {
    expect(() =>
      buildBaileysMessagePayload({
        ...baseMessage,
        lessonTitle: "",
        externalUrl: null,
      }),
    ).toThrow(/must contain text or media/);
  });
});

describe("getLocalLessonMediaPath", () => {
  const prevAppDataDir = process.env.APP_DATA_DIR;
  const prevDataDir = process.env.DATA_DIR;
  const prevUploadsDir = process.env.UPLOADS_DIR;

  afterEach(() => {
    if (prevAppDataDir === undefined) delete process.env.APP_DATA_DIR;
    else process.env.APP_DATA_DIR = prevAppDataDir;
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevUploadsDir === undefined) delete process.env.UPLOADS_DIR;
    else process.env.UPLOADS_DIR = prevUploadsDir;
  });

  it("resolves local lesson media under the configured lessons uploads dir", () => {
    process.env.APP_DATA_DIR = "/tmp/holy-course-data";
    delete process.env.DATA_DIR;
    delete process.env.UPLOADS_DIR;

    const resolved = getLocalLessonMediaPath("/uploads/lessons/lesson-1.mp3");
    expect(resolved).toBe(
      path.resolve("/tmp/holy-course-data/public/uploads/lessons/lesson-1.mp3"),
    );
  });

  it("rejects traversal or invalid local lesson media paths", () => {
    expect(getLocalLessonMediaPath("https://example.com/a.mp3")).toBeNull();
    expect(() =>
      getLocalLessonMediaPath("/uploads/lessons/../secret.mp3"),
    ).toThrow(/Invalid local lesson media path/);
    expect(() =>
      getLocalLessonMediaPath("/uploads/lessons/%2e%2e/secret.mp3"),
    ).toThrow(/Invalid local lesson media path/);
  });
});
