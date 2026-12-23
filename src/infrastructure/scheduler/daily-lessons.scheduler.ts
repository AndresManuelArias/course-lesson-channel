import cron from "node-cron";

const GLOBAL_KEY = "__dailyLessonsCronStarted__" as const;

type GlobalWithScheduler = typeof globalThis & {
  [GLOBAL_KEY]?: boolean;
};

export function isInternalCronDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const normalized = (env.DISABLE_INTERNAL_CRON ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(normalized);
}

export function getSchedulerBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.APP_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const host = env.HOST?.trim() || "127.0.0.1";
  const port = env.PORT?.trim() || "3000";
  return `http://${host}:${port}`;
}

function getBaseUrl(): string {
  return getSchedulerBaseUrl(process.env);
}

async function runDueNowTick(): Promise<void> {
  const baseUrl = getBaseUrl();
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error("[cron-scheduler] CRON_SECRET is not configured; skipping tick");
    return;
  }

  const url = `${baseUrl}/api/cron/daily-lessons`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ dueNow: true, catchUp: true }),
      cache: "no-store",
    });

    const text = await response.text();
    let payload: unknown = text;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      // keep raw text
    }

    if (!response.ok) {
      console.error("[cron-scheduler] endpoint returned error", {
        status: response.status,
        payload,
      });
      return;
    }

    const result = (payload ?? {}) as {
      processed?: number;
      sent?: number;
      skipped?: number;
      completed?: number;
      failed?: number;
    };
    console.info("[cron-scheduler] tick completed", {
      processed: result.processed ?? 0,
      sent: result.sent ?? 0,
      skipped: result.skipped ?? 0,
      completed: result.completed ?? 0,
      failed: result.failed ?? 0,
    });
  } catch (error) {
    console.error("[cron-scheduler] failed to call cron endpoint", {
      url,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function startDailyLessonsScheduler(): void {
  const g = globalThis as GlobalWithScheduler;
  if (g[GLOBAL_KEY]) {
    return;
  }

  if (isInternalCronDisabled(process.env)) {
    g[GLOBAL_KEY] = true;
    console.info("[cron-scheduler] disabled by DISABLE_INTERNAL_CRON");
    return;
  }

  g[GLOBAL_KEY] = true;

  if (process.env.NODE_ENV === "test") {
    console.info("[cron-scheduler] disabled in test environment");
    return;
  }

  cron.schedule("* * * * *", async () => {
    console.info("[cron-scheduler] minute tick", { at: new Date().toISOString() });
    await runDueNowTick();
  });

  console.info("[cron-scheduler] started (every minute)", {
    baseUrl: getBaseUrl(),
  });
}
