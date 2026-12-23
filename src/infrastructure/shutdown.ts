import { prisma } from "@/db/client";
import { getContainer } from "@/infrastructure/container";

const GLOBAL_KEY = "__appShutdownHandlersRegistered__" as const;
type GlobalWithShutdown = typeof globalThis & { [GLOBAL_KEY]?: boolean };

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[shutdown] received ${signal}, closing resources...`);

  try {
    const container = getContainer();
    await container.whatsappChannel?.disconnectChannel?.();
  } catch (error) {
    console.warn("[shutdown] error disconnecting whatsapp channel", error);
  }

  try {
    await prisma.$disconnect();
  } catch (error) {
    console.warn("[shutdown] error disconnecting prisma", error);
  }
}

export function registerShutdownHandlers(): void {
  const g = globalThis as GlobalWithShutdown;
  if (g[GLOBAL_KEY]) return;
  g[GLOBAL_KEY] = true;

  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  for (const signal of signals) {
    process.once(signal, () => {
      void shutdown(signal).finally(() => {
        // In desktop mode, Next standalone is a child process; exit cleanly.
        if (process.env.APP_DESKTOP_MODE === "true") {
          process.exit(0);
        }
      });
    });
  }
}
