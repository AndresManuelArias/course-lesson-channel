/**
 * Composition root (dependency injection).
 *
 * Hexagonal boundary:
 * - This is the ONLY place that may import concrete adapters and wire them to
 *   application ports/use cases.
 * - Driving adapters (src/app route handlers/UI) must resolve use cases from here.
 * - Domain and application layers must never import from infrastructure or adapters.
 *
 * Wires adapters (persistence, WhatsApp, media) to application use cases
 * based on environment configuration. Implemented in later phases (F2/F3).
 */
export {};
