import type { User } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  IdGeneratorPort,
  UserRepositoryPort,
} from "@/application/ports/out";

export interface RegisterUserInput {
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in?: boolean;
  is_active?: boolean;
}

export class RegisterUserUseCase implements UseCase<RegisterUserInput, User> {
  constructor(
    private readonly users: UserRepositoryPort,
    private readonly ids: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: RegisterUserInput): Promise<User> {
    const name = input.name.trim();
    if (!name) {
      throw new Error("User name is required");
    }

    const phone = input.whatsapp_phone.trim();
    if (!phone) {
      throw new Error("User whatsapp_phone is required");
    }

    const timezone = input.timezone.trim();
    if (!timezone) {
      throw new Error("User timezone is required");
    }

    const existing = await this.users.findByWhatsappPhone(phone);
    if (existing) {
      throw new Error(`User already exists for whatsapp_phone: ${phone}`);
    }

    return this.users.create({
      id: this.ids.generate(),
      name,
      whatsapp_phone: phone,
      timezone,
      opted_in: input.opted_in ?? false,
      is_active: input.is_active ?? true,
      created_at: this.clock.now(),
    });
  }
}
