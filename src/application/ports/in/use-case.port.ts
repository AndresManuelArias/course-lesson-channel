/**
 * Generic inbound port: a use case with a single execute operation.
 */
export interface UseCase<Input, Output> {
  execute(input: Input): Promise<Output>;
}
