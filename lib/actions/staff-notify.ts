"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireStaff } from "@/lib/auth-guard";
import { audit, auditName } from "@/lib/audit";
import { canManageStaff } from "@/lib/roles";
import { flattenZodError, staffNotifySchema } from "@/lib/validation";
import { getEmailProvider } from "@/lib/email";
import { getSiteUrl } from "@/lib/site-url";
import { sendTelegramTo, telegramApi, telegramConfigured, telegramWebhookSecret } from "@/lib/telegram";
import type { ActionResult } from "@/lib/action-result";

/** Свой профиль — любой сотрудник; чужой — только администратор */
async function targetUser(userId: string | null) {
  const me = await requireStaff();
  if (!userId || userId === me.id) return { id: me.id, me };
  await requireAdmin();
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
  await prisma.user.update({
    where: { id },
    data: {
      telegramChatId: d.telegramChatId || null,
      notifyEmail: d.notifyEmail || null,
      notifyNewOrders: d.notifyNewOrders,
      notifyCancelled: d.notifyCancelled,
      notifyLowStock: d.notifyLowStock,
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
  const me = await requireAdmin();
  if (!telegramConfigured()) return { ok: false, error: "Нет TELEGRAM_BOT_TOKEN в .env" };
  const url = `${getSiteUrl()}/api/telegram/webhook`;
  if (!url.startsWith("https://")) return { ok: false, error: `Telegram принимает только HTTPS-адрес, а сайт: ${getSiteUrl()} (NEXT_PUBLIC_SITE_URL в .env)` };
  try {
    await telegramApi("setWebhook", { url, secret_token: telegramWebhookSecret(), allowed_updates: ["message"], drop_pending_updates: true });
    const bot = await telegramApi<{ username?: string }>("getMe", {});
    await audit(me, { section: "settings", action: "telegram", summary: `Бот @${bot.username ?? "?"} подключён к сайту` });
    return { ok: true, error: `Бот @${bot.username ?? "?"} подключён: ${url}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
