import type { LessonContentType } from "@/domain/entities";

/**
 * Provider-agnostic message payload for a lesson delivery.
 */
export interface WhatsAppLessonMessage {
  toPhone: string;
  lessonTitle: string;
  contentType: LessonContentType;
  mediaUrl: string | null;
  externalUrl: string | null;
  caption: string | null;
}

export interface WhatsAppSendResult {
  providerMessageId: string;
  /** Raw provider status, when available (e.g. "sent"). */
  providerStatus?: string;
}

export interface WhatsAppInboundMessage {
  phone: string;
  messageId: string;
  timestamp?: number | null;
}

/**
 * Out port: WhatsApp delivery provider (simulator, Meta Cloud API, or Baileys).
 * Implementations must only handle transport; business rules stay in use cases/domain.
 */
export interface WhatsAppPort {
  sendLessonMessage(message: WhatsAppLessonMessage): Promise<WhatsAppSendResult>;
  setReadReceiptHandler?(
    handler: (providerMessageId: string) => Promise<void>,
  ): void;
  setInboundMessageHandler?(
    handler: (message: WhatsAppInboundMessage) => Promise<void>,
  ): void;
}
