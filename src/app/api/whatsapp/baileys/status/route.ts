import { getContainer } from "@/infrastructure/container";
import {
  isBaileysAdminAuthorized,
  snapshotToResponse,
  unauthorizedResponse,
  unsupportedProviderResponse,
} from "../_shared";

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

    const snapshot = channel.getChannelSnapshot();
    return Response.json(await snapshotToResponse(snapshot), { status: 200 });
  } catch (error) {
    console.error("[whatsapp/baileys/status] GET error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
