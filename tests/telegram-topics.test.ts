import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

type Sent = { method: string; body: Record<string, unknown> };
let sent: Sent[] = [];

beforeEach(() => {
  sent = [];
  process.env.TELEGRAM_BOT_TOKEN = "123:test";
  process.env.AUTH_SECRET = "test-secret";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      sent.push({ method: url.split("/").pop()!, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

async function webhook(message: Record<string, unknown>) {
  const { POST } = await import("@/app/api/telegram/webhook/route");
  const { telegramWebhookSecret } = await import("@/lib/telegram");
  return POST(
    new Request("http://x/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": telegramWebhookSecret() },
      body: JSON.stringify({ message }),
    })
  );
}

describe("Telegram: темы в группе", () => {
  it("sendTelegramTo передаёт номер темы", async () => {
    const { sendTelegramTo } = await import("@/lib/telegram");
    await sendTelegramTo("-1001234567890", "hi", "42");
    await sendTelegramTo("-1001234567890", "hi", null);
    expect(sent[0].body.message_thread_id).toBe(42);
    expect(sent[1].body).not.toHaveProperty("message_thread_id");
  });

  it("/chatid в теме — ответ в ту же тему с chat ID и номером темы", async () => {
    await webhook({
      chat: { id: -1001234567890, type: "supergroup", is_forum: true },
      text: "/chatid@lastoria_bot",
      message_thread_id: 7,
      is_topic_message: true,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].body.message_thread_id).toBe(7);
    expect(String(sent[0].body.text)).toContain("-1001234567890");
    expect(String(sent[0].body.text)).toContain("<code>7</code>");
  });

  it("/chatid в общей теме (General) — без номера темы", async () => {
    await webhook({ chat: { id: -1001234567890, type: "supergroup", is_forum: true }, text: "/chatid" });
    expect(sent[0].body).not.toHaveProperty("message_thread_id");
    expect(String(sent[0].body.text)).toContain("General");
  });

  it("в группе бот молчит на обычные сообщения и чужие /start", async () => {
    await webhook({ chat: { id: -1001234567890, type: "supergroup" }, text: "привет всем" });
    await webhook({ chat: { id: -1001234567890, type: "supergroup" }, text: "/start abcdefabcdefabcdefabcdef" });
    expect(sent).toHaveLength(0);
  });

  it("в личке — как раньше: подсказка с chat ID", async () => {
    await webhook({ chat: { id: 555111, type: "private" }, text: "hello" });
    expect(String(sent[0].body.text)).toContain("555111");
  });

  it("номер темы проверяется", async () => {
    const { isValidThreadId } = await import("@/lib/telegram");
    expect(isValidThreadId("42")).toBe(true);
    expect(isValidThreadId("0")).toBe(false);
    expect(isValidThreadId("-5")).toBe(false);
    expect(isValidThreadId("abc")).toBe(false);
  });
});

describe("Telegram: куда уходят уведомления", () => {
  async function setup(settings: Record<string, string | null>) {
    const { prisma } = (await import("@/lib/prisma")) as unknown as { prisma: Record<string, unknown> };
    prisma.settings = { findUnique: async () => settings };
    prisma.user = { findMany: async () => [] };
    prisma.rolePermission = { findMany: async () => [] };
    prisma.notificationLog = { create: async () => ({}) };
    return import("@/lib/notifications");
  }
  const item = [{ name: "Моцарелла", unit: "KG" as const, quantity: 0.5, minQuantity: 1 }];

  it("«Пора закупить» — в свою тему, если задана", async () => {
    const { notifyLowStock } = await setup({ telegramChatId: "-1001234567890", telegramThreadId: "7", telegramStockThreadId: "9" });
    await notifyLowStock(item);
    expect(sent.map((s) => s.body.message_thread_id)).toEqual([9]);
  });

  it("тема склада не задана — в тему заказов; темы нет — общая лента", async () => {
    let n = await setup({ telegramChatId: "-1001234567890", telegramThreadId: "7", telegramStockThreadId: null });
    await n.notifyLowStock(item);
    expect(sent.at(-1)!.body.message_thread_id).toBe(7);
    n = await setup({ telegramChatId: "-1001234567890", telegramThreadId: null, telegramStockThreadId: null });
    await n.notifyLowStock(item);
    expect(sent.at(-1)!.body).not.toHaveProperty("message_thread_id");
  });
});
