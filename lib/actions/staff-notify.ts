"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { accessOf, requireModule, requireStaff } from "@/lib/auth-guard";
import { audit, auditName } from "@/lib/audit";
import { canManageStaff } from "@/lib/roles";
import { flattenZodError, staffNotifySchema } from "@/lib/validation";
import { getEmailProvider } from "@/lib/email";
import { getSiteUrl } from "@/lib/site-url";
import { isValidChatId, isValidThreadId, sendTelegramTo, telegramApi, telegramConfigured, telegramWebhookSecret } from "@/lib/telegram";
import type { ActionResult } from "@/lib/action-result";

/** Свой профиль — любой сотрудник; чужой — только администратор */
async function targetUser(userId: string | null) {
  const me = await requireStaff();
  if (!userId || userId === me.id) return { id: me.id, me };
  await requireModule("users", "EDIT");
  // Уведомления администратора меняет только администратор (иначе их можно перенаправить себе)
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!target || !canManageStaff(me.role, target.role)) return { id: "", me, denied: "Уведомления администратора меняет только администратор" };
  return { id: userId, me };
}

/** Кого касается изменение — для журнала действий */
async function whom(id: string, me: { id: string }) {
  return id === me.id ? "свои" : `сотрудника ${await auditName.user(id)}`;
}

function done() {
  revalidatePath("/admin/profile");
  revalidatePath("/admin/users");
}

export async function saveStaffNotify(userId: string | null, raw: unknown): Promise<ActionResult> {
  const { id, me, denied } = await targetUser(userId);
  if (denied) return { ok: false, error: denied };
  const parsed = staffNotifySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  // Кому склад не виден — «Пора закупить» не включается
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true, permissions: true } });
  const seesStock = !!target && (await accessOf(target)).stock !== "NONE";
  await prisma.user.update({
    where: { id },
    data: {
      telegramChatId: d.telegramChatId || null,
      notifyEmail: d.notifyEmail || null,
      notifyNewOrders: d.notifyNewOrders,
      notifyCancelled: d.notifyCancelled,
      notifyLowStock: d.notifyLowStock && seesStock,
    },
  });
  await audit(me, { section: "users", action: "notify", summary: `Изменены ${await whom(id, me)} уведомления`, entityId: id });
  done();
  return { ok: true };
}

/** Ссылка t.me/<бот>?start=<код> — действует 30 минут */
export async function createTelegramLink(userId: string | null): Promise<ActionResult> {
  const { id, denied } = await targetUser(userId);
  if (denied) return { ok: false, error: denied };
  if (!telegramConfigured()) return { ok: false, error: "Бот не настроен: нет TELEGRAM_BOT_TOKEN в .env (README, раздел Telegram)" };
  let bot: { username?: string };
  try {
    bot = await telegramApi<{ username?: string }>("getMe", {});
  } catch {
    return { ok: false, error: "Не удалось связаться с Telegram — проверьте TELEGRAM_BOT_TOKEN" };
  }
  if (!bot.username) return { ok: false, error: "У бота нет имени пользователя" };
  const token = randomBytes(16).toString("hex");
  await prisma.user.update({
    where: { id },
    data: { telegramLinkToken: token, telegramLinkExpires: new Date(Date.now() + 30 * 60 * 1000) },
  });
  return { ok: true, url: `https://t.me/${bot.username}?start=${token}` };
}

export async function disconnectTelegram(userId: string | null): Promise<ActionResult> {
  const { id, me, denied } = await targetUser(userId);
  if (denied) return { ok: false, error: denied };
  await prisma.user.update({ where: { id }, data: { telegramChatId: null, telegramLinkToken: null, telegramLinkExpires: null } });
  await audit(me, { section: "users", action: "notify", summary: `Отключён Telegram (${await whom(id, me)} уведомления)`, entityId: id });
  done();
  return { ok: true };
}

/** Пробное уведомление в Telegram и на e-mail сотрудника */
export async function sendTestNotification(userId: string | null): Promise<ActionResult> {
  const { id, denied } = await targetUser(userId);
  if (denied) return { ok: false, error: denied };
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return { ok: false, error: "Сотрудник не найден" };
  const sent: string[] = [];
  const errors: string[] = [];
  if (user.telegramChatId) {
    try {
      await sendTelegramTo(user.telegramChatId, "🔔 Пробное уведомление La Storia — Telegram работает.");
      sent.push("Telegram");
    } catch (error) {
      errors.push(`Telegram: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (user.notifyEmail) {
    try {
      await getEmailProvider().send({
        to: user.notifyEmail,
        subject: "Пробное уведомление La Storia",
        text: "E-mail для уведомлений работает.",
        html: "<p>E-mail для уведомлений La Storia работает.</p>",
      });
      sent.push("e-mail");
    } catch (error) {
      errors.push(`E-mail: ${error instanceof Error ? error.message : error}`);
    }
  }
  if (!sent.length && !errors.length) return { ok: false, error: "Не указаны ни Telegram, ни e-mail" };
  if (errors.length) return { ok: false, error: errors.join("; ") };
  return { ok: true, error: `Отправлено: ${sent.join(" и ")}` };
}

/** Подключить webhook бота (нужно один раз, чтобы работала кнопка «Подключить Telegram») */
export async function connectTelegramBot(): Promise<ActionResult> {
  const me = await requireModule("settings", "EDIT");
  if (!telegramConfigured()) return { ok: false, error: "Нет TELEGRAM_BOT_TOKEN в .env" };
  const url = `${getSiteUrl()}/api/telegram/webhook`;
  if (!url.startsWith("https://")) return { ok: false, error: `Telegram принимает только HTTPS-адрес, а сайт: ${getSiteUrl()} (NEXT_PUBLIC_SITE_URL в .env)` };
  try {
    await telegramApi("setWebhook", { url, secret_token: telegramWebhookSecret(), allowed_updates: ["message"], drop_pending_updates: true });
    // Команда в меню бота: в группе выбор из меню «/» допишет @имя_бота — так команда точно дойдёт до бота
    await telegramApi("setMyCommands", {
      commands: [{ command: "chatid", description: "Chat ID и номер темы — для настроек La Storia" }],
    }).catch(() => undefined);
    const bot = await telegramApi<{ username?: string }>("getMe", {});
    await audit(me, { section: "settings", action: "telegram", summary: `Бот @${bot.username ?? "?"} подключён к сайту` });
    return { ok: true, error: `Бот @${bot.username ?? "?"} подключён: ${url}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Настройки → Уведомления: «Проверить общий чат» — пробное сообщение в общий
 * чат и темы из формы (можно до сохранения). Пустой chat ID — из .env.
 */
export async function sendGroupTest(raw: { chatId: string; threadId: string; stockThreadId: string }): Promise<ActionResult> {
  await requireModule("settings", "EDIT");
  if (!telegramConfigured()) return { ok: false, error: "Бот не настроен: нет TELEGRAM_BOT_TOKEN в .env" };
  const chatId = raw.chatId.trim() || process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || "";
  if (!chatId) return { ok: false, error: "Не указан chat ID общего чата" };
  if (!isValidChatId(chatId)) return { ok: false, error: "Chat ID — число (у групп начинается с «-100»)" };
  const threads = [
    { label: "заказы", id: raw.threadId.trim() },
    { label: "«Пора закупить»", id: raw.stockThreadId.trim() || raw.threadId.trim() },
  ];
  for (const t of threads) {
    if (t.id && !isValidThreadId(t.id)) return { ok: false, error: `Номер темы (${t.label}) — целое число` };
  }
  // Одна и та же тема — одно сообщение
  const targets = threads.filter((t, i) => threads.findIndex((x) => x.id === t.id) === i);
  const sent: string[] = [];
  const errors: string[] = [];
  for (const t of targets) {
    const where = t.id ? `тема ${t.id}` : "общая лента";
    const purpose = targets.length > 1 ? t.label : "все уведомления";
    try {
      await sendTelegramTo(chatId, `✅ Проверка La Storia: сюда будут приходить уведомления (${purpose}).`, t.id || null);
      sent.push(`${where} (${purpose})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${where}: ${/thread not found/i.test(message) ? "тема не найдена — проверьте номер" : message}`);
    }
  }
  if (errors.length) return { ok: false, error: [...(sent.length ? [`Отправлено: ${sent.join(", ")}`] : []), ...errors].join("; ") };
  return { ok: true, error: `Отправлено: ${sent.join(", ")}` };
}
