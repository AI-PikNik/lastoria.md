import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/notifications";
import { isValidWebhookSecret, sendTelegramTo } from "@/lib/telegram";

/**
 * Webhook Telegram-бота: привязка сотрудника к уведомлениям.
 * Сотрудник жмёт «Подключить Telegram» в админке → ссылка t.me/<бот>?start=<код>
 * → бот получает «/start <код>» и записывает chat ID в профиль сотрудника.
 * Запросы без секретного заголовка (его знает только Telegram) отклоняются.
 */
export async function POST(request: Request) {
  if (!isValidWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return new Response("forbidden", { status: 403 });
  }
  const update = (await request.json().catch(() => null)) as {
    message?: { chat?: { id?: number; type?: string }; text?: string; from?: { first_name?: string } };
  } | null;
  const chatId = update?.message?.chat?.id;
  const text = update?.message?.text?.trim() ?? "";
  if (!chatId) return Response.json({ ok: true });

  const token = /^\/start\s+([a-f0-9]{24,64})$/i.exec(text)?.[1];
  try {
    if (token) {
      const user = await prisma.user.findFirst({
        where: { telegramLinkToken: token, telegramLinkExpires: { gt: new Date() }, isActive: true },
      });
      if (user) {
        await prisma.user.update({
          where: { id: user.id },
          data: { telegramChatId: String(chatId), telegramLinkToken: null, telegramLinkExpires: null },
        });
        await sendTelegramTo(
          String(chatId),
          `✅ Готово, ${escapeHtml(user.name)}! Уведомления La Storia будут приходить сюда.\nЧто получать — в админке: «Мои уведомления».`
        );
      } else {
        await sendTelegramTo(String(chatId), "Ссылка устарела. Нажмите «Подключить Telegram» в админке ещё раз.");
      }
    } else {
      await sendTelegramTo(String(chatId), `Ваш chat ID: <code>${chatId}</code>\nЧтобы получать уведомления, нажмите «Подключить Telegram» в админке La Storia.`);
    }
  } catch (error) {
    console.error("[telegram webhook]", error instanceof Error ? error.message : error);
  }
  return Response.json({ ok: true });
}
