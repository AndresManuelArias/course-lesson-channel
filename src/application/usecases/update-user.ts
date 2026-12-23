import type { User } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { UserRepositoryPort } from "@/application/ports/out";

export interface UpdateUserInput {
  userId: string;
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in?: boolean;
  is_active?: boolean;
}

export class UpdateUserUseCase implements UseCase<UpdateUserInput, User> {
  constructor(private readonly users: UserRepositoryPort) {}

  async execute(input: UpdateUserInput): Promise<User> {
    const userId = input.userId.trim();
    if (!userId) throw new Error("User id is required");

    const existing = await this.users.findById(userId);
    if (!existing) throw new Error(`User not found: ${userId}`);

    const name = input.name.trim();
    if (!name) throw new Error("User name is required");

    const phone = input.whatsapp_phone.trim();
    if (!phone) throw new Error("User whatsapp_phone is required");

    const timezone = input.timezone.trim();
    if (!timezone) throw new Error("User timezone is required");

    const byPhone = await this.users.findByWhatsappPhone(phone);
    if (byPhone && byPhone.id !== userId) {
      throw new Error(`User already exists for whatsapp_phone: ${phone}`);
    }

    const updated = await this.users.update(userId, {
      name,
      whatsapp_phone: phone,
      timezone,
      opted_in: input.opted_in ?? existing.opted_in,
      is_active: input.is_active ?? existing.is_active,
    });
    if (!updated) throw new Error(`User not found: ${userId}`);
    return updated;
  }
}
