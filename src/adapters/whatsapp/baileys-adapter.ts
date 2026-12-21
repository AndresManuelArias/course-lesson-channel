import { mkdir, readFile } from "node:fs/promises";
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
  WhatsAppLessonMessage,
  WhatsAppPort,
  WhatsAppSendResult,
} from "@/application/ports/out";
import { buildLessonText } from "./meta-cloud-adapter";

const CONNECT_TIMEOUT_MS = 60_000;

const baileysLogger = pino({ level: "silent" });

export type BaileysAdapterConfig = {
  authDir: string;
};

export class BaileysAdapter implements WhatsAppPort {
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

  constructor(config: BaileysAdapterConfig) {
    this.authDir = resolve(config.authDir);
  }

  setReadReceiptHandler(
    handler: (providerMessageId: string) => Promise<void>,
  ): void {
    this.readReceiptHandler = handler;
  }

  async connect(): Promise<void> {
    if (this.loggedOut) {
      throw new Error(
        "Baileys session is logged out. Remove its auth directory and run `npm run whatsapp:login` again.",
      );
    }
    if (this.socket?.status === "open") return;
    if (this.connectPromise) return this.connectPromise;

    const connection = this.openConnection();
    this.connectPromise = connection;
    try {
      await connection;
    } finally {
      if (this.connectPromise === connection) {
        this.connectPromise = undefined;
      }
    }
  }

  async disconnect(): Promise<void> {
    this.rejectConnectionWaiter(new Error("Baileys connection was stopped."));
    const socket = this.socket;
    this.socket = undefined;
    this.connectPromise = undefined;
    if (socket) await socket.end(undefined);
    await this.credentialWrites;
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
    const payload = buildBaileysMessagePayload(message);
    if (
      message.mediaUrl &&
      (message.contentType === "audio" || message.contentType === "video")
    ) {
      const localMediaPath = getLocalLessonMediaPath(message.mediaUrl);
      if (localMediaPath) {
        const media = await readFile(localMediaPath);
        if ("audio" in payload) payload.audio = media;
        else if ("video" in payload) payload.video = media;
      }
    }

    const sentMessage = await socket.sendMessage(
      jid,
      payload,
    );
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
        console.info(
          "[Baileys] Scan this QR code from WhatsApp > Linked devices:",
        );
        qrcode.generate(qr, { small: true });
      }

      if (connection === "open") {
        console.info("[Baileys] WhatsApp linked-device connection is ready.");
        this.resolveConnectionWaiter();
      } else if (
        connection === "close" &&
        getDisconnectStatusCode(lastDisconnect?.error) ===
          DisconnectReason.loggedOut
      ) {
        this.loggedOut = true;
        this.rejectConnectionWaiter(
          new Error(
            "Baileys session was logged out. Remove its auth directory and pair the device again.",
          ),
        );
      }
    });

    socket.ev.on("message-receipt.update", (updates) => {
      for (const { key, receipt } of updates) {
        if (!key.fromMe || !key.id || !receipt.readTimestamp) continue;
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

  if (!body) {
    throw new Error("WhatsApp lesson message must contain text or media.");
  }
  return { text: body };
}

function inferMimeType(url: string, type: "audio" | "video"): string {
  const path = url.split(/[?#]/, 1)[0].toLowerCase();
  if (type === "audio") {
    if (path.endsWith(".ogg")) return "audio/ogg; codecs=opus";
    if (path.endsWith(".m4a") || path.endsWith(".mp4")) return "audio/mp4";
    if (path.endsWith(".wav")) return "audio/wav";
    return "audio/mpeg";
  }

  if (path.endsWith(".webm")) return "video/webm";
  if (path.endsWith(".mov")) return "video/quicktime";
  return "video/mp4";
}

function getLocalLessonMediaPath(mediaUrl: string): string | null {
  const match = /^\/uploads\/lessons\/([A-Za-z0-9._-]+)$/.exec(mediaUrl);
  if (!match) {
    if (mediaUrl.startsWith("/uploads/lessons/")) {
      throw new Error("Invalid local lesson media path.");
    }
    return null;
  }

  const uploadsDir = resolve(process.cwd(), "public", "uploads", "lessons");
  const mediaPath = resolve(uploadsDir, match[1]);
  if (!mediaPath.startsWith(`${uploadsDir}${sep}`)) {
    throw new Error("Invalid local lesson media path.");
  }
  return mediaPath;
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
