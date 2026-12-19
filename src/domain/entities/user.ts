/**
 * Domain entity: User (alumno / destinatario de WhatsApp).
 * Mirrors `users` in doc/data_base/data_base.md.
 */
export interface User {
  id: string;
  name: string;
  whatsapp_phone: string;
  timezone: string;
  opted_in: boolean;
  is_active: boolean;
  created_at: Date;
}
