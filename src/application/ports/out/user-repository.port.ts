import type { User } from "@/domain/entities";

export interface CreateUserRecord {
  id: string;
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in: boolean;
  is_active: boolean;
  created_at: Date;
}

export interface UpdateUserRecord {
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in: boolean;
  is_active: boolean;
}

/**
 * Out port: persistence for User.
 */
export interface UserRepositoryPort {
  findById(id: string): Promise<User | null>;
  findByWhatsappPhone(phone: string): Promise<User | null>;
  list(): Promise<User[]>;
  create(record: CreateUserRecord): Promise<User>;
  update(id: string, record: UpdateUserRecord): Promise<User | null>;
  deleteById(id: string): Promise<boolean>;
}
