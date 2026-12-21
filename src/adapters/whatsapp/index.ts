export {
  BaileysAdapter,
  buildBaileysMessagePayload,
  normalizeBaileysRecipient,
} from "./baileys-adapter";
export type { BaileysAdapterConfig } from "./baileys-adapter";

export { LocalSimulatorAdapter } from "./local-simulator-adapter";
export type {
  LocalSimulatorAdapterOptions,
  LocalSimulatorSendRecord,
} from "./local-simulator-adapter";

export {
  MetaCloudAdapter,
  buildMetaMessagePayload,
  buildLessonText,
  normalizeWhatsAppRecipient,
} from "./meta-cloud-adapter";
export type { MetaCloudAdapterConfig } from "./meta-cloud-adapter";
