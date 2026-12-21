import { getContainer } from "@/infrastructure/container";
import {
  isBaileysAdminAuthorized,
  snapshotToResponse,
  unauthorizedResponse,
  unsupportedProviderResponse,
} from "../_shared";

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

    try {
      await channel.connectChannel();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const snapshot = channel.getChannelSnapshot();
      return Response.json(
        {
          ...(await snapshotToResponse(snapshot)),
          error: message,
        },
        { status: 409 },
      );
    }

    const snapshot = channel.getChannelSnapshot();
    return Response.json(
      {
        ok: true,
        ...(await snapshotToResponse(snapshot)),
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[whatsapp/baileys/connect] POST error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
