/**
 * Out port: generates unique identifiers for new entities.
 */
export interface IdGeneratorPort {
  generate(): string;
}
