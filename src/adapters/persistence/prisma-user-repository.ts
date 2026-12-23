import type { PrismaClient } from "@prisma/client";
import type { User } from "@/domain/entities";
import type {
  CreateUserRecord,
  UpdateUserRecord,
  UserRepositoryPort,
} from "@/application/ports/out";

function toDomain(record: {
  id: string;
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in: boolean;
  is_active: boolean;
  created_at: Date;
}): User {
  return {
    id: record.id,
    name: record.name,
    whatsapp_phone: record.whatsapp_phone,
    timezone: record.timezone,
    opted_in: record.opted_in,
    is_active: record.is_active,
    created_at: record.created_at,
  };
}

export class PrismaUserRepository implements UserRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async findByWhatsappPhone(phone: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({
      where: { whatsapp_phone: phone },
    });
    return row ? toDomain(row) : null;
  }

  async list(): Promise<User[]> {
    const rows = await this.prisma.user.findMany({
      orderBy: { created_at: "asc" },
    });
    return rows.map(toDomain);
  }

  async create(record: CreateUserRecord): Promise<User> {
    const row = await this.prisma.user.create({
      data: {
        id: record.id,
        name: record.name,
        whatsapp_phone: record.whatsapp_phone,
        timezone: record.timezone,
        opted_in: record.opted_in,
        is_active: record.is_active,
        created_at: record.created_at,
      },
    });
    return toDomain(row);
  }

  async update(id: string, record: UpdateUserRecord): Promise<User | null> {
    try {
      const row = await this.prisma.user.update({
        where: { id },
        data: {
          name: record.name,
          whatsapp_phone: record.whatsapp_phone,
          timezone: record.timezone,
          opted_in: record.opted_in,
          is_active: record.is_active,
        },
      });
      return toDomain(row);
    } catch (error) {
      const code = (error as { code?: string } | undefined)?.code;
      if (code === "P2025") return null;
      throw error;
    }
  }

  async deleteById(id: string): Promise<boolean> {
    try {
      await this.prisma.user.delete({ where: { id } });
      return true;
    } catch (error) {
      const code = (error as { code?: string } | undefined)?.code;
      if (code === "P2025") return false;
      throw error;
    }
  }
}
