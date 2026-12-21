import { BaileysAdapter } from "../src/adapters/whatsapp/baileys-adapter";
import { getServerEnv } from "../src/infrastructure/config/env";

const adapter = new BaileysAdapter(getServerEnv().whatsapp.baileys);
let stopping = false;

const stop = () => {
  stopping = true;
  void adapter.disconnect().catch((error: unknown) => {
    console.error(
      "[Baileys] Failed to close the connection:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  });
};

process.once("SIGINT", stop);
process.once("SIGTERM", stop);

try {
  await adapter.connect();
  console.info(
    "[Baileys] Device paired. Auth state saved; stop this command before starting the app.",
  );
} catch (error) {
  if (!stopping) {
    console.error(
      "[Baileys] Pairing failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  }
} finally {
  await adapter.disconnect();
}
