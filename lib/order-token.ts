import { randomBytes } from "node:crypto";

/**
 * Ссылка покупателя на страницу заказа (/order/<токен>): по ней видны имя,
 * телефон и адрес, поэтому токен — 144 случайных бита из криптостойкого
 * генератора (cuid по умолчанию в базе предсказуем: время + счётчик).
 */
export function newOrderToken(): string {
  return randomBytes(18).toString("base64url");
}
