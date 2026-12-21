import { randomUUID } from "node:crypto";
import type { IdGeneratorPort } from "@/application/ports/out";

export class CryptoIdGenerator implements IdGeneratorPort {
  generate(): string {
    return randomUUID();
  }
}
