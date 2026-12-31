import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { resolve, sep } from "node:path";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState as loadMultiFileAuthState,
  type AnyMessageContent,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import type {
  WhatsAppChannelControlPort,
  WhatsAppChannelSnapshot,
  WhatsAppChannelStatus,
  WhatsAppChannelUser,
  WhatsAppLessonMessage,
  WhatsAppPort,
  WhatsAppSendResult,
  WhatsAppTestMessageResult,
  WhatsAppTestMessageStatus,
} from "@/application/ports/out";
import { getLessonsUploadsDir } from "@/infrastructure/paths";
import { buildLessonText } from "./meta-cloud-adapter";

const CONNECT_TIMEOUT_MS = 60_000;
const MAX_TRACKED_TEST_MESSAGES = 50;

const baileysLogger = pino({ level: "silent" });

export type BaileysAdapterConfig = {
  authDir: string;
};

export class BaileysAdapter implements WhatsAppPort, WhatsAppChannelControlPort {
  private readonly authDir: string;
  private socket?: WASocket;
  private connectPromise?: Promise<void>;
  private connectionWaiter?: {
    resolve: () => void;
    reject: (error: Error) => void;
  };
  private credentialWrites: Promise<void> = Promise.resolve();
  private credentialWriteError?: Error;
  private loggedOut = false;
  private readReceiptHandler?: (providerMessageId: string) => Promise<void>;
  private inboundMessageHandler?: (input: { phone: string; messageId: string; timestamp?: number | null }) => Promise<void>;

  private status: WhatsAppChannelStatus = "disconnected";
  private latestQr: string | null = null;
  private channelUser: WhatsAppChannelUser | null = null;
  private readonly testMessages = new Map<string, WhatsAppTestMessageStatus>();
  private testMessageOrder: string[] = [];

  constructor(config: BaileysAdapterConfig) {
    this.authDir = resolve(config.authDir);
  }

  setReadReceiptHandler(
    handler: (providerMessageId: string) => Promise<void>,
  ): void {
    this.readReceiptHandler = handler;
  }

  setInboundMessageHandler(
    handler: (input: { phone: string; messageId: string; timestamp?: number | null }) => Promise<void>,
  ): void {
    this.inboundMessageHandler = handler;
  }

  getChannelSnapshot(): WhatsAppChannelSnapshot {
    return {
      provider: "baileys",
      status: this.status,
      qr: this.latestQr,
      user: this.channelUser,
      recentTestMessages: this.testMessageOrder
        .map((id) => this.testMessages.get(id))
        .filter((m): m is WhatsAppTestMessageStatus => m !== undefined),
    };
  }

  async connectChannel(): Promise<void> {
    if (this.loggedOut) {
      await this.resetLoggedOutSession();
    }
    this.startConnect();
  }

  async disconnectChannel(): Promise<void> {
    await this.disconnect();
  }

  async sendTestMessage(
    toPhone: string,
    text: string,
  ): Promise<WhatsAppTestMessageResult> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error("Test message text is required.");
    }

    await this.connect();
    const socket = this.socket;
    if (!socket || socket.status !== "open") {
      throw new Error("Baileys connection closed before sending the message.");
    }

    const normalizedRecipient = normalizeBaileysRecipient(toPhone);
    const jid = `${normalizedRecipient}@s.whatsapp.net`;
    const sentMessage = await socket.sendMessage(jid, { text: trimmed });
    const providerMessageId = sentMessage?.key.id;
    if (!providerMessageId) {
      throw new Error("Baileys did not return a message ID for the send.");
    }

    this.recordTestMessage({
      providerMessageId,
      toPhone: normalizedRecipient,
      sentAt: new Date().toISOString(),
      readAt: null,
    });

    return { providerMessageId, providerStatus: "sent" };
  }

  getStatus(): WhatsAppChannelStatus {
    return this.status;
  }

  getQr(): string | null {
    return this.latestQr;
  }

  /**
   * Starts the WhatsApp connection in the background (idempotent).
   * Returns immediately; use getChannelSnapshot()/getStatus() to observe progress.
   * Throws synchronously only for invalid state (e.g. logged-out session).
   */
  startConnect(): void {
    if (this.loggedOut) {
      throw new Error(
        "Baileys session is logged out. Remove its auth directory and run `npm run whatsapp:login` again.",
      );
    }
    if (this.socket?.status === "open") {
      this.status = "connected";
      return;
    }
    if (this.connectPromise) return;

    this.status = "connecting";
    const connection = this.openConnection();
    this.connectPromise = connection;
    // Side-effect logging only; keep the original promise rejecting for awaiters.
    void connection
      .catch((error) => {
        if (this.status === "connecting") {
          this.status = "disconnected";
        }
        console.error("[Baileys] Connection attempt failed", {
          error: toError(error).message,
        });
      })
      .then(() => {
        if (this.connectPromise === connection) {
          this.connectPromise = undefined;
        }
      });
  }

  async connect(): Promise<void> {
    this.startConnect();
    if (this.socket?.status === "open") return;
    if (this.connectPromise) await this.connectPromise;
  }

  async disconnect(): Promise<void> {
    this.rejectConnectionWaiter(new Error("Baileys connection was stopped."));
    const socket = this.socket;
    this.socket = undefined;
    this.connectPromise = undefined;
    if (socket) await socket.end(undefined);
    await this.credentialWrites;
    if (!this.loggedOut) {
      this.status = "disconnected";
    }
    if (this.credentialWriteError) throw this.credentialWriteError;
  }

  async sendLessonMessage(
    message: WhatsAppLessonMessage,
  ): Promise<WhatsAppSendResult> {
    await this.connect();
    const socket = this.socket;
    if (!socket || socket.status !== "open") {
      throw new Error("Baileys connection closed before sending the message.");
    }

    const jid = `${normalizeBaileysRecipient(message.toPhone)}@s.whatsapp.net`;
    const whatsappMediaUrl = resolveWhatsAppMediaUrl(message.mediaUrl);
    const whatsappMessage =
      whatsappMediaUrl === message.mediaUrl
        ? message
        : { ...message, mediaUrl: whatsappMediaUrl };
    const payload = buildBaileysMessagePayload(whatsappMessage);
    if (
      whatsappMediaUrl &&
      (message.contentType === "audio" ||
        message.contentType === "video" ||
        message.contentType === "image" ||
        message.contentType === "document")
    ) {
      const localMediaPath = getLocalLessonMediaPath(whatsappMediaUrl);
      if (localMediaPath) {
        const media = await readFile(localMediaPath);
        if ("audio" in payload) payload.audio = media;
        else if ("video" in payload) payload.video = media;
        else if ("image" in payload) payload.image = media;
        else if ("document" in payload) payload.document = media;
      }
    }

    // WhatsApp audio messages do not support captions like image/video/document.
    // Send lesson text as a separate message so the student receives the text.
    const body = buildLessonText(whatsappMessage);
    if (body && whatsappMessage.contentType === "audio" && whatsappMessage.mediaUrl) {
      await socket.sendMessage(jid, { text: body });
    }

    const sentMessage = await socket.sendMessage(jid, payload);
    const providerMessageId = sentMessage?.key.id;
    if (!providerMessageId) {
      throw new Error("Baileys did not return a message ID for the send.");
    }

    return { providerMessageId, providerStatus: "sent" };
  }

  private async openConnection(): Promise<void> {
    const socket = await this.getSocket();
    if (socket.status === "open") return;

    const ready = this.waitForConnection();
    try {
      if (socket.status === "idle" || socket.status === "closed") {
        await Promise.all([socket.connect(), ready]);
      } else {
        await ready;
      }
      await this.credentialWrites;
      if (this.credentialWriteError) throw this.credentialWriteError;
    } catch (error) {
      this.rejectConnectionWaiter(toError(error));
      throw error;
    }
  }

  private async resetLoggedOutSession(): Promise<void> {
    const socket = this.socket;
    this.socket = undefined;
    this.connectPromise = undefined;
    this.rejectConnectionWaiter(
      new Error("Baileys session was reset for a new login."),
    );
    if (socket) await socket.end(undefined);
    await this.credentialWrites;
    await rm(this.authDir, { recursive: true, force: true });

    this.loggedOut = false;
    this.status = "disconnected";
    this.latestQr = null;
    this.channelUser = null;
    this.credentialWrites = Promise.resolve();
    this.credentialWriteError = undefined;
  }

  private async getSocket(): Promise<WASocket> {
    if (this.socket && this.socket.status !== "destroyed") return this.socket;

    await mkdir(this.authDir, { recursive: true, mode: 0o700 });
    const authState = await loadMultiFileAuthState(this.authDir);

    const socket = makeWASocket({
      auth: authState.state,
      logger: baileysLogger,
      autoConnect: false,
      reconnect: true,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    this.socket = socket;

    socket.ev.on("creds.update", () => {
      this.credentialWrites = this.credentialWrites
        .then(() => authState.saveCreds())
        .catch((error: unknown) => {
          this.credentialWriteError = toError(error);
          console.error("[Baileys] Failed to save authentication state", {
            error: this.credentialWriteError.message,
          });
        });
    });

    socket.ev.on("connection.update", ({ connection, qr, lastDisconnect }) => {
      if (qr) {
        this.latestQr = qr;
        this.status = "qr";
        console.info(
          "[Baileys] Scan this QR code from WhatsApp > Linked devices:",
        );
        qrcode.generate(qr, { small: true });
      }

      if (connection === "connecting") {
        if (this.status !== "qr") {
          this.status = "connecting";
        }
      }

      if (connection === "open") {
        this.status = "connected";
        this.latestQr = null;
        this.channelUser = extractChannelUser(socket);
        console.info("[Baileys] WhatsApp linked-device connection is ready.");
        this.resolveConnectionWaiter();
      } else if (connection === "close") {
        const loggedOut =
          getDisconnectStatusCode(lastDisconnect?.error) ===
          DisconnectReason.loggedOut;
        if (loggedOut) {
          this.loggedOut = true;
          this.status = "logged_out";
          this.latestQr = null;
          this.channelUser = null;
          this.rejectConnectionWaiter(
            new Error(
              "Baileys session was logged out. Remove its auth directory and pair the device again.",
            ),
          );
        } else {
          this.channelUser = null;
          if (this.status !== "connecting" && this.status !== "qr") {
            this.status = "disconnected";
          }
        }
      }
    });

    socket.ev.on("message-receipt.update", (updates) => {
      for (const { key, receipt } of updates) {
        if (!key.fromMe || !key.id || !receipt.readTimestamp) continue;

        this.markTestMessageRead(key.id, receipt.readTimestamp);

        const handler = this.readReceiptHandler;
        if (handler) {
          void handler(key.id).catch((error: unknown) => {
            console.error("[Baileys] Failed to process read receipt", {
              providerMessageId: key.id,
              error: toError(error).message,
            });
          });
        }
      }
    });

    socket.ev.on("messages.upsert", ({ messages, type }) => {
      if (type !== "notify") return;
      const handler = this.inboundMessageHandler;
      if (!handler) return;

      for (const msg of messages) {
        const key = msg.key;
        if (!key || key.fromMe) continue;

        const remoteJid = key.remoteJid ?? "";
        if (!remoteJid) continue;
        // Ignore groups, broadcasts, status and newsletters.
        if (
          remoteJid === "status@broadcast" ||
          remoteJid.endsWith("@g.us") ||
          remoteJid.endsWith("@broadcast") ||
          remoteJid.endsWith("@newsletter")
        ) {
          continue;
        }

        // Only direct user chats (s.whatsapp.net). Skip lids/unknown formats.
        if (!remoteJid.endsWith("@s.whatsapp.net")) continue;

        const phone = remoteJid.replace(/@s\.whatsapp\.net$/, "").trim();
        if (!/^\d{7,15}$/.test(phone)) continue;

        const messageId = typeof key.id === "string" ? key.id : "";
        if (!messageId) continue;

        const rawTs = msg.messageTimestamp as unknown;
        const timestamp =
          typeof rawTs === "number"
            ? rawTs
            : rawTs && typeof rawTs === "object" && typeof (rawTs as { toNumber?: () => number }).toNumber === "function"
              ? (rawTs as { toNumber: () => number }).toNumber()
              : null;

        void handler({ phone, messageId, timestamp }).catch((error: unknown) => {
          console.error("[Baileys] Failed to process inbound message", {
            phone,
            messageId,
            error: toError(error).message,
          });
        });
      }
    });

    return socket;
  }

  private waitForConnection(): Promise<void> {
    if (this.socket?.status === "open") return Promise.resolve();

    return new Promise<void>((resolveConnection, rejectConnection) => {
      const timeout = setTimeout(() => {
        this.connectionWaiter = undefined;
        rejectConnection(
          new Error(
            `Timed out after ${CONNECT_TIMEOUT_MS}ms waiting for Baileys to connect.`,
          ),
        );
      }, CONNECT_TIMEOUT_MS);

      this.connectionWaiter = {
        resolve: () => {
          clearTimeout(timeout);
          this.connectionWaiter = undefined;
          resolveConnection();
        },
        reject: (error) => {
          clearTimeout(timeout);
          this.connectionWaiter = undefined;
          rejectConnection(error);
        },
      };
    });
  }

  private resolveConnectionWaiter(): void {
    this.connectionWaiter?.resolve();
  }

  private rejectConnectionWaiter(error: Error): void {
    this.connectionWaiter?.reject(error);
  }

  private recordTestMessage(message: WhatsAppTestMessageStatus): void {
    this.testMessages.set(message.providerMessageId, message);
    this.testMessageOrder.push(message.providerMessageId);
    while (this.testMessageOrder.length > MAX_TRACKED_TEST_MESSAGES) {
      const oldest = this.testMessageOrder.shift();
      if (oldest) this.testMessages.delete(oldest);
    }
  }

  private markTestMessageRead(providerMessageId: string, readTimestamp: unknown): void {
    const existing = this.testMessages.get(providerMessageId);
    if (!existing || existing.readAt) return;
    this.testMessages.set(providerMessageId, {
      ...existing,
      readAt: toIsoTimestamp(readTimestamp),
    });
  }
}

export function normalizeBaileysRecipient(phone: string): string {
  const phoneWithoutFormatting = phone
    .trim()
    .replace(/^\+/, "")
    .replace(/[\s().-]/g, "");
  if (!/^\d{7,15}$/.test(phoneWithoutFormatting)) {
    throw new Error("WhatsApp recipient must be a valid international phone number.");
  }
  return phoneWithoutFormatting;
}

export function buildBaileysMessagePayload(
  message: WhatsAppLessonMessage,
): AnyMessageContent {
  const body = buildLessonText(message);

  if (message.contentType === "audio" && message.mediaUrl) {
    return {
      audio: { url: message.mediaUrl },
      mimetype: inferMimeType(message.mediaUrl, "audio"),
    };
  }

  if (message.contentType === "video" && message.mediaUrl) {
    return {
      video: { url: message.mediaUrl },
      mimetype: inferMimeType(message.mediaUrl, "video"),
      ...(body ? { caption: body } : {}),
    };
  }

  if (message.contentType === "image" && message.mediaUrl) {
    return {
      image: { url: message.mediaUrl },
      mimetype: inferMimeType(message.mediaUrl, "image"),
      ...(body ? { caption: body } : {}),
    };
  }

  if (message.contentType === "document" && message.mediaUrl) {
    const fileName = message.mediaUrl.split("/").pop()?.split("?")[0] || "documento";
    return {
      document: { url: message.mediaUrl },
      mimetype: inferMimeType(message.mediaUrl, "document"),
      fileName,
      ...(body ? { caption: body } : {}),
    };
  }

  if (!body) {
    // File/media lesson with no visible text: send media without caption when possible.
    if (message.mediaUrl && (message.contentType === "image" || message.contentType === "document")) {
      if (message.contentType === "image") {
        return { image: { url: message.mediaUrl }, mimetype: inferMimeType(message.mediaUrl, "image") };
      }
      const fileName = message.mediaUrl.split("/").pop()?.split("?")[0] || "documento";
      return { document: { url: message.mediaUrl }, mimetype: inferMimeType(message.mediaUrl, "document"), fileName };
    }
    throw new Error("WhatsApp lesson message must contain text or media.");
  }
  return { text: body };
}

function inferMimeType(url: string, type: "audio" | "video" | "image" | "document"): string {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  if (type === "audio") {
    if (path.endsWith(".ogg")) return "audio/ogg; codecs=opus";
    if (path.endsWith(".m4a") || path.endsWith(".mp4")) return "audio/mp4";
    if (path.endsWith(".wav")) return "audio/wav";
    return "audio/mpeg";
  }

  if (type === "video") {
    if (path.endsWith(".webm")) return "video/webm";
    if (path.endsWith(".mov")) return "video/quicktime";
    return "video/mp4";
  }

  if (type === "image") {
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".webp")) return "image/webp";
    if (path.endsWith(".gif")) return "image/gif";
    return "image/jpeg";
  }

  if (path.endsWith(".pdf")) return "application/pdf";
  if (path.endsWith(".doc")) return "application/msword";
  if (path.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (path.endsWith(".xls")) return "application/vnd.ms-excel";
  if (path.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (path.endsWith(".ppt")) return "application/vnd.ms-powerpoint";
  if (path.endsWith(".pptx")) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (path.endsWith(".txt")) return "text/plain";
  if (path.endsWith(".zip")) return "application/zip";
  return "application/octet-stream";
}

export function resolveWhatsAppMediaUrl(mediaUrl: string | null): string | null {
  if (!mediaUrl || !/^\/uploads\/lessons\/.+\.(?:mp4|webm)$/i.test(mediaUrl)) {
    return mediaUrl;
  }

  if (/\.mp4$/i.test(mediaUrl)) return mediaUrl;

  const mp4Url = mediaUrl.replace(/\.webm$/i, ".mp4");
  const mp4Path = getLocalLessonMediaPath(mp4Url);
  return mp4Path && existsSync(mp4Path) ? mp4Url : mediaUrl;
}

export function getLocalLessonMediaPath(mediaUrl: string): string | null {
  const match = /^\/uploads\/lessons\/([A-Za-z0-9._-]+)$/.exec(mediaUrl);
  if (!match) {
    if (mediaUrl.startsWith("/uploads/lessons/")) {
      throw new Error("Invalid local lesson media path.");
    }
    return null;
  }

  const fileName = match[1];
  const candidates = [
    resolve(getLessonsUploadsDir()),
    resolve(process.cwd(), "public", "uploads", "lessons"),
  ];

  for (const uploadsDir of candidates) {
    const mediaPath = resolve(uploadsDir, fileName);
    if (!mediaPath.startsWith(`${uploadsDir}${sep}`)) {
      throw new Error("Invalid local lesson media path.");
    }
    if (existsSync(mediaPath)) return mediaPath;
  }

  // Default to configured dir (best error context for missing-file case).
  const preferredDir = resolve(getLessonsUploadsDir());
  return resolve(preferredDir, fileName);
}

function getDisconnectStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("output" in error)) {
    return undefined;
  }
  const output = error.output;
  if (
    output &&
    typeof output === "object" &&
    "statusCode" in output &&
    typeof output.statusCode === "number"
  ) {
    return output.statusCode;
  }
  return undefined;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function toIsoTimestamp(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value > 1_000_000_000_000 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  if (value && typeof value === "object" && value !== null && "toNumber" in value) {
    const maybe = (value as { toNumber?: unknown }).toNumber;
    if (typeof maybe === "function") {
      const n = maybe.call(value);
      if (typeof n === "number" && Number.isFinite(n) && n > 0) {
        const ms = n > 1_000_000_000_000 ? n : n * 1000;
        return new Date(ms).toISOString();
      }
    }
  }
  return new Date().toISOString();
}

function extractChannelUser(socket: WASocket): WhatsAppChannelUser | null {
  const user = socket.user;
  if (!user) return null;
  const id = user.id?.trim() || undefined;
  const name = user.name?.trim() || undefined;
  if (!id && !name) return null;
  return { id, name };
}
