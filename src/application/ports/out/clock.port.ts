/**
 * Out port: time source. Keeps use cases deterministic and testable.
 */
export interface ClockPort {
  now(): Date;
}
