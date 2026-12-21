import type { ClockPort } from "@/application/ports/out";

export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}
