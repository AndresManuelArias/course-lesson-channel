import { timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import type { WhatsAppChannelSnapshot } from "@/application/ports/out";
import type { AppContainer } from "@/infrastructure/container";

export function extractProvidedSecret(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (token) return token;
  }

  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  if (headerSecret) return headerSecret;

  const adminSecret = request.headers.get("x-admin-secret")?.trim();
  if (adminSecret) return adminSecret;

  return null;
}

function safeEqualSecret(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export function isBaileysAdminAuthorized(
  request: Request,
  container: AppContainer,
): boolean {
  // Safe local-dev convenience for the admin panel.
  if (container.config.nodeEnv === "development") return true;

  // Desktop local app runs on loopback and has no separate admin auth UI.
  // The shell is responsible for keeping the server local-only.
  if (container.config.runtime.desktopMode) return true;

  const providedSecret = extractProvidedSecret(request);
  const expectedSecret = container.config.cron.secret;
  if (!providedSecret || !expectedSecret) return false;
  return safeEqualSecret(providedSecret, expectedSecret);
}

export function unauthorizedResponse(): Response {
  return Response.json(
    {
      error:
        "Unauthorized. Baileys admin endpoints require development mode or a valid admin/cron secret.",
    },
    { status: 401 },
  );
}

export async function snapshotToResponse(
  snapshot: WhatsAppChannelSnapshot,
): Promise<{
  provider: "baileys";
  status: WhatsAppChannelSnapshot["status"];
  qr: string | null;
  qrDataUrl: string | null;
  user: WhatsAppChannelSnapshot["user"];
  recentTestMessages: NonNullable<WhatsAppChannelSnapshot["recentTestMessages"]>;
}> {
  let qrDataUrl: string | null = null;
  if (snapshot.qr) {
    try {
      qrDataUrl = await QRCode.toDataURL(snapshot.qr, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 320,
      });
    } catch {
      // QR string is still returned; client can render it if needed.
      qrDataUrl = null;
    }
  }

  return {
    provider: snapshot.provider,
    status: snapshot.status,
    qr: snapshot.qr,
    qrDataUrl,
    user: snapshot.user,
    recentTestMessages: snapshot.recentTestMessages ?? [],
  };
}

export function unsupportedProviderResponse(provider: string): Response {
  return Response.json(
    {
      provider,
      status: "unsupported",
      qr: null,
      qrDataUrl: null,
      user: null,
      message:
        "WhatsApp Baileys channel is only available when WHATSAPP_PROVIDER=baileys.",
    },
    { status: 409 },
  );
}
