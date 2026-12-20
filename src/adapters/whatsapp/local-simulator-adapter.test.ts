import { describe, expect, it, vi } from "vitest";

import { LessonContentType } from "@/domain/entities";
import type { WhatsAppLessonMessage } from "@/application/ports/out";

import { LocalSimulatorAdapter } from "./local-simulator-adapter";

const baseMessage: WhatsAppLessonMessage = {
  toPhone: "+5215512345678",
  lessonTitle: "Lección 1",
  contentType: LessonContentType.AUDIO,
  mediaUrl: "https://cdn.example.com/audio-1.mp3",
  externalUrl: null,
  caption: "Escucha con atención",
};

describe("LocalSimulatorAdapter", () => {
  it("returns a synthetic provider message id and simulated status (no external call)", async () => {
    const adapter = new LocalSimulatorAdapter({
      idFactory: () => "sim_fixed_1",
      now: () => new Date("2026-03-01T10:00:00Z"),
      log: false,
    });

    const result = await adapter.sendLessonMessage(baseMessage);

    expect(result).toEqual({
      providerMessageId: "sim_fixed_1",
      providerStatus: "simulated_sent",
    });
  });

  it("records the simulated send for local dev/test inspection", async () => {
    const adapter = new LocalSimulatorAdapter({
      idFactory: () => "sim_fixed_2",
      now: () => new Date("2026-03-01T10:00:00Z"),
      log: false,
    });

    await adapter.sendLessonMessage(baseMessage);

    expect(adapter.sentMessages).toHaveLength(1);
    expect(adapter.sentMessages[0]).toEqual({
      providerMessageId: "sim_fixed_2",
      toPhone: "+5215512345678",
      lessonTitle: "Lección 1",
      contentType: LessonContentType.AUDIO,
      mediaUrl: "https://cdn.example.com/audio-1.mp3",
      externalUrl: null,
      caption: "Escucha con atención",
      sentAt: new Date("2026-03-01T10:00:00Z"),
    });
  });

  it("generates unique ids by default", async () => {
    const adapter = new LocalSimulatorAdapter({ log: false });

    const a = await adapter.sendLessonMessage(baseMessage);
    const b = await adapter.sendLessonMessage({ ...baseMessage, lessonTitle: "Lección 2" });

    expect(a.providerMessageId).toMatch(/^sim_/);
    expect(b.providerMessageId).toMatch(/^sim_/);
    expect(a.providerMessageId).not.toBe(b.providerMessageId);
  });

  it("logs to console when enabled (local dev visibility)", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    const adapter = new LocalSimulatorAdapter({
      idFactory: () => "sim_log_1",
      log: true,
    });

    await adapter.sendLessonMessage(baseMessage);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain("LocalSimulatorAdapter");
    spy.mockRestore();
  });
});
