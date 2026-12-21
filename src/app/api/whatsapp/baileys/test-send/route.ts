import { getContainer } from "@/infrastructure/container";
import {
  isBaileysAdminAuthorized,
  unauthorizedResponse,
  unsupportedProviderResponse,
} from "../_shared";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const DEFAULT_TEST_MESSAGE =
  "Hola 👋 Este es un mensaje de prueba de Holy Course Bible (canal Baileys).";

export async function GET(request: Request): Promise<Response> {
  try {
    const container = getContainer();
    if (!isBaileysAdminAuthorized(request, container)) {
      return unauthorizedResponse();
    }

    const channel = container.whatsappChannel;
    if (!channel) {
      return unsupportedProviderResponse(container.config.whatsapp.provider);
    }

    const url = new URL(request.url);
    const messageId = url.searchParams.get("messageId")?.trim();
    const snapshot = channel.getChannelSnapshot();
    const recentTestMessages = snapshot.recentTestMessages ?? [];

    if (messageId) {
      const message = recentTestMessages.find(
        (m) => m.providerMessageId === messageId,
      );
      if (!message) {
        return Response.json(
          { error: "Test message not found", messageId },
          { status: 404 },
        );
      }
      return Response.json({ ok: true, message }, { status: 200 });
    }

    return Response.json({ ok: true, recentTestMessages }, { status: 200 });
  } catch (error) {
    console.error("[whatsapp/baileys/test-send] GET error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const container = getContainer();
    if (!isBaileysAdminAuthorized(request, container)) {
      return unauthorizedResponse();
    }

    const channel = container.whatsappChannel;
    if (!channel) {
      return unsupportedProviderResponse(container.config.whatsapp.provider);
    }

    const rawBody = await request.text();
    let payload: unknown = {};
    try {
      payload = rawBody.trim() === "" ? {} : (JSON.parse(rawBody) as unknown);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (!isRecord(payload)) {
      return Response.json(
        { error: "Request body must be a JSON object" },
        { status: 400 },
      );
    }

    const userId = asNonEmptyString(payload.userId);
    const to = asNonEmptyString(payload.to);
    const message = asNonEmptyString(payload.message) ?? DEFAULT_TEST_MESSAGE;

    let recipientPhone = to;
    let recipientUserId: string | null = null;
    let recipientName: string | null = null;

    if (userId) {
      const users = await container.useCases.listUsers.execute({});
      const user = users.find((u) => u.id === userId) ?? null;
      if (!user) {
        return Response.json(
          { error: "User not found", userId },
          { status: 404 },
        );
      }
      recipientUserId = user.id;
      recipientName = user.name;
      recipientPhone = user.whatsapp_phone;
    }

    if (!recipientPhone) {
      return Response.json(
        {
          error:
            'Missing recipient. Provide {"userId":"..."} or {"to":"+569...","message":"..."}.',
        },
        { status: 400 },
      );
    }

    const snapshot = channel.getChannelSnapshot();
    if (snapshot.status !== "connected") {
      return Response.json(
        {
          error:
            "WhatsApp Baileys channel is not connected. Connect it before sending a test message.",
          status: snapshot.status,
        },
        { status: 409 },
      );
    }

    const result = await channel.sendTestMessage(recipientPhone, message);

    return Response.json(
      {
        ok: true,
        provider: "baileys",
        to: recipientPhone,
        userId: recipientUserId,
        userName: recipientName,
        message,
        providerMessageId: result.providerMessageId,
        providerStatus: result.providerStatus ?? "sent",
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[whatsapp/baileys/test-send] POST error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
