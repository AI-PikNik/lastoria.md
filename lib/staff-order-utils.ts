import { randomBytes } from "node:crypto";

/** Заказ в зале без телефона: уникальная заглушка, чтобы гости не склеивались в одного «клиента» */
export const GUEST_PHONE_PREFIX = "guest-";

export function guestPhone(): string {
  return `${GUEST_PHONE_PREFIX}${randomBytes(4).toString("hex")}`;
}

/** Телефон-заглушка (гость в зале или обезличенный клиент) — показывать как «без телефона» */
export function isPlaceholderPhone(phone: string): boolean {
  return phone.startsWith(GUEST_PHONE_PREFIX) || phone.startsWith("deleted-");
}
