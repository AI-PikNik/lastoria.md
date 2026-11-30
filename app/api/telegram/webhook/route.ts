import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/notifications";
import { isValidWebhookSecret, sendTelegramTo } from "@/lib/telegram";

/**
 * Webhook Telegram-бота: привязка сотрудника к уведомлениям.
 * Сотрудник жмёт «Подключить Telegram» в админке → ссылка t.me/<бот>?start=<код>
 * → бот получает «/start <код>» и записывает chat ID в профиль сотрудника.
 * /chatid — в любом чате (и в теме группы) бот отвечает chat ID и номер темы.
 * В группах на остальные сообщения бот не отвечает.
 * Запросы без секретного заголовка (его знает только Telegram) отклоняются.
 */
export async function POST(request: Request) {
  if (!isValidWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return new Response("forbidden", { status: 403 });
  }
  const update = (await request.json().catch(() => null)) as {
    message?: {
      chat?: { id?: number; type?: string; title?: string; is_forum?: boolean };
      text?: string;
      from?: { first_name?: string };
      message_thread_id?: number;
      is_topic_message?: boolean;
    };
  } | null;
  const message = update?.message;
  const chatId = message?.chat?.id;
  const text = message?.text?.trim() ?? "";
  if (!chatId) return Response.json({ ok: true });
  const isPrivate = message?.chat?.type === "private";
  // Ответ — в ту же тему, откуда пришла команда
  const threadId = message?.is_topic_message ? message.message_thread_id : undefined;

  const token = /^\/start\s+([a-f0-9]{24,64})$/i.exec(text)?.[1];
  const askChatId = /^\/chatid(@\w+)?$/i.test(text);
  try {
    if (askChatId) {
      const lines = [`Chat ID: <code>${chatId}</code>`];
      if (!isPrivate) {
        if (threadId) lines.push(`Номер темы: <code>${threadId}</code>`);
        else if (message?.chat?.is_forum) lines.push("Это общая тема (General) — номер темы оставьте пустым.");
        lines.push("", "Впишите в админке La Storia: Настройки → Уведомления.");
      }
      await sendTelegramTo(String(chatId), lines.join("\n"), threadId);
    } else if (!isPrivate) {
      // В группах отвечаем только на /chatid — остальные сообщения не наши
    } else if (token) {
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
