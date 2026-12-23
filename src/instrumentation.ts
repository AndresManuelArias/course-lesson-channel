export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startDailyLessonsScheduler } = await import(
      "@/infrastructure/scheduler/daily-lessons.scheduler"
    );
    const { registerShutdownHandlers } = await import("@/infrastructure/shutdown");
    registerShutdownHandlers();
    startDailyLessonsScheduler();
  }
}
