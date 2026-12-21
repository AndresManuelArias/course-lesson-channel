import type { User } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { UserRepositoryPort } from "@/application/ports/out";

export type ListUsersInput = Record<string, never>;

export class ListUsersUseCase implements UseCase<ListUsersInput, User[]> {
  constructor(private readonly users: UserRepositoryPort) {}

  async execute(_input: ListUsersInput): Promise<User[]> {
    void _input;
    return this.users.list();
  }
}
