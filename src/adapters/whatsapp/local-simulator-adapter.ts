import type {
  WhatsAppLessonMessage,
  WhatsAppPort,
  WhatsAppSendResult,
} from "@/application/ports/out";

export type LocalSimulatorSendRecord = {
  providerMessageId: string;
  toPhone: string;
  lessonTitle: string;
  contentType: WhatsAppLessonMessage["contentType"];
  mediaUrl: string | null;
  externalUrl: string | null;
  caption: string | null;
  sentAt: Date;
};

export type LocalSimulatorAdapterOptions = {
  /**
   * Optional id factory for tests/determinism. Defaults to crypto.randomUUID().
   */
  idFactory?: () => string;
  /**
   * Optional clock for record timestamps (defaults to Date.now).
   */
  now?: () => Date;
  /**
   * When true (default), logs simulated sends to console for local dev visibility.
   */
  log?: boolean;
};

function defaultIdFactory(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sim_${crypto.randomUUID()}`;
  }
  // Fallback for older runtimes; still unique enough for local simulation.
  return `sim_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

/**
 * Local/dev WhatsApp adapter (HU-09, HU-10).
 *
 * Simulates a provider send without any external call. It returns a synthetic
 * provider message id so the application can persist the same delivery fields
 * it would persist for a real provider.
 */
export class LocalSimulatorAdapter implements WhatsAppPort {
  private readonly idFactory: () => string;
  private readonly now: () => Date;
  private readonly log: boolean;
  private readonly _sent: LocalSimulatorSendRecord[] = [];

  constructor(options: LocalSimulatorAdapterOptions = {}) {
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? true;
  }

  /** In-memory record of simulated sends (useful for local dev/tests). */
  get sentMessages(): readonly LocalSimulatorSendRecord[] {
    return this._sent;
  }

  async sendLessonMessage(
    message: WhatsAppLessonMessage,
  ): Promise<WhatsAppSendResult> {
    const providerMessageId = this.idFactory();
    const record: LocalSimulatorSendRecord = {
      providerMessageId,
      toPhone: message.toPhone,
      lessonTitle: message.lessonTitle,
      contentType: message.contentType,
      mediaUrl: message.mediaUrl,
      externalUrl: message.externalUrl,
      caption: message.caption,
      sentAt: this.now(),
    };
    this._sent.push(record);

    if (this.log) {
      // Console is the simplest local-dev trace; no framework/logger dependency.
      console.info("[LocalSimulatorAdapter] simulated WhatsApp send", {
        providerMessageId,
        to: message.toPhone,
        lessonTitle: message.lessonTitle,
        contentType: message.contentType,
        mediaUrl: message.mediaUrl,
        externalUrl: message.externalUrl,
      });
    }

    return {
      providerMessageId,
      providerStatus: "simulated_sent",
    };
  }
}
