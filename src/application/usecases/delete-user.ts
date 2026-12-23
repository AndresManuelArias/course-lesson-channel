import type { UseCase } from "@/application/ports/in";
import type { UserRepositoryPort } from "@/application/ports/out";

export interface DeleteUserInput {
  userId: string;
}

export interface DeleteUserResult {
  deleted: boolean;
  userId: string;
}

export class DeleteUserUseCase implements UseCase<DeleteUserInput, DeleteUserResult> {
  constructor(private readonly users: UserRepositoryPort) {}

  async execute(input: DeleteUserInput): Promise<DeleteUserResult> {
    const userId = input.userId.trim();
    if (!userId) throw new Error("User id is required");
    const deleted = await this.users.deleteById(userId);
    if (!deleted) throw new Error(`User not found: ${userId}`);
    return { deleted: true, userId };
  }
}
