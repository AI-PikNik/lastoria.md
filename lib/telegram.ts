import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Telegram Bot API: токен бота — в .env (TELEGRAM_BOT_TOKEN) */
export function telegramConfigured(): boolean {
  return !!process.env.TELEGRAM_BOT_TOKEN;
}

export async function telegramApi<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("not configured: TELEGRAM_BOT_TOKEN missing");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!res.ok || !data?.ok) throw new Error(`Telegram API ${method}: ${data?.description ?? res.status}`);
  return data.result as T;
}

/** threadId — номер темы в группе с темами (message_thread_id); пусто — общая лента */
export function sendTelegramTo(chatId: string, text: string, threadId?: string | number | null) {
  return telegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(threadId ? { message_thread_id: Number(threadId) } : {}),
  });
}

/**
 * Секрет webhook (заголовок X-Telegram-Bot-Api-Secret-Token): выводится из
 * AUTH_SECRET и токена бота — отдельно хранить ничего не нужно.
 */
export function telegramWebhookSecret(): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "")
    .update(`telegram-webhook:${process.env.TELEGRAM_BOT_TOKEN ?? ""}`)
    .digest("hex")
    .slice(0, 48);
}

export function isValidWebhookSecret(header: string | null): boolean {
  if (!header || !process.env.TELEGRAM_BOT_TOKEN || !process.env.AUTH_SECRET) return false;
  const expected = Buffer.from(telegramWebhookSecret());
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Чат ID: число (у групп — отрицательное) */
export function isValidChatId(value: string): boolean {
  return /^-?\d{4,20}$/.test(value.trim());
}

/** Номер темы в группе: целое положительное число */
export function isValidThreadId(value: string): boolean {
  return /^\d{1,10}$/.test(value.trim()) && Number(value) > 0;
}
