export type WhatsAppChannelStatus =
  | "disconnected"
  | "connecting"
  | "qr"
  | "connected"
  | "logged_out";

export type WhatsAppChannelUser = {
  id?: string;
  name?: string;
};

export type WhatsAppChannelSnapshot = {
  provider: "baileys";
  status: WhatsAppChannelStatus;
  /** Latest QR string from Baileys (render to a QR image on the client or via qrDataUrl). */
  qr: string | null;
  /** Optional connected WhatsApp account info. */
  user: WhatsAppChannelUser | null;
  /** Recent test messages sent through this channel (in-memory, newest last). */
  recentTestMessages?: WhatsAppTestMessageStatus[];
};

export type WhatsAppTestMessageResult = {
  providerMessageId: string;
  providerStatus?: string;
};

export type WhatsAppTestMessageStatus = {
  providerMessageId: string;
  toPhone: string;
  sentAt: string;
  readAt: string | null;
};

/**
 * Optional control surface for a WhatsApp channel that requires interactive
 * connection (e.g. Baileys linked-device QR login). Not all WhatsAppPort
 * implementations support this; the composition root exposes it when available.
 */
export interface WhatsAppChannelControlPort {
  getChannelSnapshot(): WhatsAppChannelSnapshot;
  connectChannel(): Promise<void>;
  disconnectChannel(): Promise<void>;
  sendTestMessage(
    toPhone: string,
    text: string,
  ): Promise<WhatsAppTestMessageResult>;
}
