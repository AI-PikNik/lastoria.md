import "server-only";
import { receiptLocation } from "@/lib/locations";
import { createTranslator } from "next-intl";
import { prisma } from "@/lib/prisma";
import { accessOf, getRoleDefaults } from "@/lib/staff-access";
import { getEmailProvider } from "@/lib/email";
import { FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { orderAddressText } from "@/lib/address";
import { sendTelegramTo, telegramConfigured } from "@/lib/telegram";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { formatQty, type StockUnitCode } from "@/lib/stock-calc";
import { formatMoney } from "@/lib/format";
import { getMessagesFor } from "@/lib/i18n/messages";
import { LOCALE_LABELS, isLocale, localizedPath, type AppLocale } from "@/lib/i18n/locales";
import { getSiteUrl } from "@/lib/site-url";
import type { Order, OrderItem, OrderStatus, Prisma } from "@/lib/generated/prisma/client";

type OrderForNotification = Order & {
  items: OrderItem[];
  /** Заведение заказа — подписывается, когда заведений несколько */
  locationLabel?: string | null;
};

export function orderNumber(order: Pick<Order, "id">): string {
  return order.id.slice(-8).toUpperCase();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function variantLabel(item: OrderItem): string {
  const snap = item.variantSnapshot as { name?: string } | null;
  return snap?.name ? ` (${snap.name})` : "";
}

/** «× 2» или «× 2 кус.» для кусков пиццы */
function qtyLabel(item: OrderItem, slice = "кус."): string {
  return item.isSlice ? `× ${item.qty} ${slice}` : `× ${item.qty}`;
}

async function logNotification(
  channel: "TELEGRAM" | "EMAIL",
  type: "NEW_ORDER" | "STATUS_CHANGED",
  payload: Record<string, unknown>,
  status: "SENT" | "FAILED",
  error?: string
) {
  try {
    await prisma.notificationLog.create({
      data: {
        channel,
        type,
        payload: payload as unknown as Prisma.InputJsonValue,
        status,
        error: error ?? null,
      },
    });
  } catch (logError) {
    console.error("[notifications] failed to write log:", logError);
  }
}

/* ─────────────── Telegram (для персонала — на русском) ─────────────── */

/** Кому отправлять: общий чат из настроек/.env и сотрудники, подписанные на событие */
export type StaffEvent = "new" | "cancelled" | "lowStock";

/** Куда писать в Telegram: чат и (для группы с темами) номер темы */
export interface TelegramTarget {
  chatId: string;
  threadId?: string | null;
}

async function recipients(event: StaffEvent | null) {
  const settings = await prisma.settings.findUnique({
    where: { id: "main" },
    select: { telegramChatId: true, telegramThreadId: true, telegramStockThreadId: true },
  });
  const generalChat = settings?.telegramChatId || process.env.TELEGRAM_ADMIN_CHAT_ID || null;
  // «Пора закупить» — в свою тему, если задана; остальное — в тему заказов
  const generalThread = (event === "lowStock" && settings?.telegramStockThreadId) || settings?.telegramThreadId || null;
  let staff = event
    ? await prisma.user.findMany({
        where: {
          isActive: true,
          ...(event === "new"
            ? { notifyNewOrders: true }
            : event === "cancelled"
              ? { notifyCancelled: true }
              : { notifyLowStock: true }),
        },
        select: { telegramChatId: true, notifyEmail: true, role: true, permissions: true },
      })
    : [];
  // «Пора закупить» — только тем, кому виден склад
  if (event === "lowStock") {
    const defaults = await getRoleDefaults();
    const allowed = await Promise.all(staff.map(async (u) => (await accessOf(u, defaults)).stock !== "NONE"));
    staff = staff.filter((_, i) => allowed[i]);
  }
  const all: TelegramTarget[] = [
    ...(generalChat ? [{ chatId: generalChat, threadId: generalThread }] : []),
    ...staff.filter((u) => u.telegramChatId).map((u) => ({ chatId: u.telegramChatId! })),
  ];
  const seen = new Set<string>();
  const chats = all.filter((t) => {
    const key = `${t.chatId}:${t.threadId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const emails = [...new Set(staff.map((u) => u.notifyEmail?.toLowerCase()).filter((e): e is string => !!e))];
  return { chats, emails };
}

async function sendTelegramMessage(text: string, chats: TelegramTarget[]): Promise<void> {
  if (!telegramConfigured() || chats.length === 0) {
    throw new Error("not configured: TELEGRAM_BOT_TOKEN / chat id missing");
  }
  const results = await Promise.allSettled(chats.map((t) => sendTelegramTo(t.chatId, text, t.threadId)));
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === results.length) throw failed[0].reason;
}

export function buildOrderTelegramText(order: OrderForNotification, headline: string): string {
  const e = escapeHtml;
  const lines = [
    `<b>${e(headline)}</b>`,
    `Заказ № ${orderNumber(order)}`,
    `Статус: ${ORDER_STATUS_LABELS[order.status]}`,
    `Клиент: ${e(order.customerName)}`,
    `Телефон: ${isPlaceholderPhone(order.phone) ? "без телефона" : e(order.phone)}`,
    `Язык клиента: ${isLocale(order.locale) ? LOCALE_LABELS[order.locale] : order.locale}`,
    `Получение: ${FULFILLMENT_LABELS[order.fulfillment]}`,
    ...(order.locationLabel ? [`Заведение: ${e(order.locationLabel)}`] : []),
    ...(order.source !== "SITE" ? [`Источник: ${ORDER_SOURCE_LABELS[order.source]}${order.createdByName ? ` (${e(order.createdByName)})` : ""}`] : []),
    `Оплата: ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`,
  ];
  if (order.deliveryCityName || order.deliveryZoneName) {
    lines.push(`Район: ${e([order.deliveryCityName, order.deliveryZoneName].filter(Boolean).join(", "))}`);
  }
  // Сотрудникам — полный адрес вместе с кодом домофона
  const address = orderAddressText(order, undefined, { intercom: true });
  if (address) lines.push(`Адрес: ${e(address)}`);
  if (order.ageConfirmed) lines.push("⚠️ В заказе алкоголь — проверить возраст (18+)");
  if (order.comment) lines.push(`Комментарий: ${e(order.comment)}`);
  lines.push(
    "",
    ...order.items.map(
      (item) =>
        `• ${e(item.nameSnapshot)}${e(variantLabel(item))} ${qtyLabel(item)} — ${formatMoney(item.lineTotal, "admin")}`
    ),
    ""
  );
  if (Number(order.deliveryFee) > 0) lines.push(`Доставка: ${formatMoney(order.deliveryFee, "admin")}`);
  lines.push(`<b>Итого: ${formatMoney(order.total, "admin")}</b>`, "", `${getSiteUrl()}/admin/orders/${order.id}`);
  return lines.join("\n");
}

async function trySendTelegram(
  order: OrderForNotification,
  type: "NEW_ORDER" | "STATUS_CHANGED",
  headline: string,
  chats: TelegramTarget[]
) {
  const text = buildOrderTelegramText(order, headline);
  try {
    await sendTelegramMessage(text, chats);
    await logNotification("TELEGRAM", type, { orderId: order.id, text }, "SENT");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] telegram ${type} failed:`, message);
    await logNotification("TELEGRAM", type, { orderId: order.id, text }, "FAILED", message);
  }
}

/* ─────────────── Email ─────────────── */

async function trySendEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  type: "NEW_ORDER" | "STATUS_CHANGED",
  orderId: string
) {
  try {
    await getEmailProvider().send({ to, subject, html, text });
    await logNotification("EMAIL", type, { orderId, to, subject }, "SENT");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[notifications] email ${type} failed:`, message);
    await logNotification("EMAIL", type, { orderId, to, subject }, "FAILED", message);
  }
}

/** Письмо клиенту — на языке, на котором он оформлял заказ. */
async function customerEmail(order: OrderForNotification, kind: "received" | "status") {
  const locale: AppLocale = isLocale(order.locale) ? order.locale : "ro";
  const messages = await getMessagesFor(locale);
  // Словарь собирается динамически (с правками из админки), поэтому ключи не типизированы
  const t = createTranslator({ locale, messages }) as unknown as (
    key: string,
    values?: Record<string, string | number>
  ) => string;
  const number = orderNumber(order);
  const status = t(`order.status.${order.status}`);
  const trackUrl = `${getSiteUrl()}${localizedPath(locale, `/order/${order.publicToken}`)}`;
  const money = (value: unknown) => formatMoney(value, locale);

  const subject =
    kind === "received"
      ? t("email.receivedSubject", { number })
      : t("email.statusSubject", { number, status });
  const intro = kind === "received" ? t("email.receivedIntro") : t("email.statusIntro", { status });

  const itemsText = order.items.map(
    (item) => `${item.nameSnapshot}${variantLabel(item)} × ${item.qty} — ${money(item.lineTotal)}`
  );
  const text = [
    intro,
    t("email.number", { number }),
    t("email.status", { status }),
    "",
    ...itemsText,
    "",
    t("email.total", { total: money(order.total) }),
    t("email.track", { url: trackUrl }),
  ].join("\n");

  const e = escapeHtml;
  const html = `
<div style="font-family: Georgia, 'Times New Roman', serif; color: #2b2118; background: #f6ebd8; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background: #fff8ee; border: 1px solid #c7a15a; border-radius: 12px; padding: 24px;">
    <p style="margin: 0; font-size: 26px; font-style: italic; font-weight: 700; color: #7a1f1f;">La Storia</p>
    <p style="margin: 2px 0 16px; font-style: italic; color: #6b5646;">Pizzeria tradizionale italiana</p>
    <h1 style="font-size: 18px; margin: 0 0 12px;">${e(intro)}</h1>
    <p style="margin: 0 0 4px;">${e(t("email.number", { number }))}</p>
    <p style="margin: 0 0 16px;"><strong>${e(t("email.status", { status }))}</strong></p>
    <table style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;">
      ${order.items
        .map(
          (item) =>
            `<tr><td style="padding: 6px 0; border-bottom: 1px solid #e2cfae;">${e(item.nameSnapshot)}${e(variantLabel(item))}</td><td style="padding: 6px 0; border-bottom: 1px solid #e2cfae; text-align: center;">× ${item.qty}</td><td style="padding: 6px 0; border-bottom: 1px solid #e2cfae; text-align: right;">${e(money(item.lineTotal))}</td></tr>`
        )
        .join("")}
    </table>
    <p style="margin: 16px 0; font-size: 16px;"><strong>${e(t("email.total", { total: money(order.total) }))}</strong></p>
    <p style="margin: 0;"><a href="${e(trackUrl)}" style="color: #7a1f1f;">${e(trackUrl)}</a></p>
  </div>
</div>`;

  return { subject, html, text };
}

/** Письмо администратору — на русском. */
function adminEmail(order: OrderForNotification, headline = "Новый заказ") {
  const body = buildOrderTelegramText(order, headline);
  const text = body.replace(/<[^>]+>/g, "");
  const html = `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap;">${body}</pre>`;
  return { subject: `${headline} № ${orderNumber(order)}`, html, text };
}

export async function notifyNewOrder(rawOrder: OrderForNotification): Promise<void> {
  const order = { ...rawOrder, locationLabel: (await receiptLocation(rawOrder.locationId))?.name ?? null };
  const to = await recipients("new");
  const headline =
    order.source === "SITE"
      ? "Новый заказ, ожидает подтверждения"
      : order.status === "CONFIRMED"
        ? `Новый заказ (${ORDER_SOURCE_LABELS[order.source].toLowerCase()}), подтверждён`
        : `Новый заказ (${ORDER_SOURCE_LABELS[order.source].toLowerCase()}), ожидает подтверждения`;
  await trySendTelegram(order, "NEW_ORDER", headline, to.chats);

  // Письмо персоналу: адрес из .env и сотрудники, подписанные на новые заказы
  const staffEmails = [...new Set([process.env.ADMIN_NOTIFICATION_EMAIL?.toLowerCase(), ...to.emails].filter((e): e is string => !!e))];
  if (staffEmails.length) {
    const mail = adminEmail(order);
    for (const email of staffEmails) await trySendEmail(email, mail.subject, mail.html, mail.text, "NEW_ORDER", order.id);
  }

  if (order.email) {
    const mail = await customerEmail(order, "received");
    await trySendEmail(order.email, mail.subject, mail.html, mail.text, "NEW_ORDER", order.id);
  }
}

const NOTIFIABLE_STATUS_CHANGES: OrderStatus[] = ["CONFIRMED", "CANCELLED", "COMPLETED"];

export async function notifyOrderStatusChange(order: OrderForNotification): Promise<void> {
  if (!NOTIFIABLE_STATUS_CHANGES.includes(order.status)) return;

  const to = await recipients(order.status === "CANCELLED" ? "cancelled" : null);
  await trySendTelegram(order, "STATUS_CHANGED", order.status === "CANCELLED" ? "Заказ отменён" : "Статус заказа изменён", to.chats);
  if (order.status === "CANCELLED") {
    const mail = adminEmail(order, "Заказ отменён");
    for (const email of to.emails) await trySendEmail(email, mail.subject, mail.html, mail.text, "STATUS_CHANGED", order.id);
  }

  if (order.email) {
    const mail = await customerEmail(order, "status");
    await trySendEmail(order.email, mail.subject, mail.html, mail.text, "STATUS_CHANGED", order.id);
  }
}

/** Администратор/оператор изменил состав или данные заказа — сообщение в Telegram */
export async function notifyOrderEdited(order: OrderForNotification, editor: string): Promise<void> {
  const to = await recipients(null);
  await trySendTelegram(order, "STATUS_CHANGED", `Заказ изменён (${editor})`, to.chats);
}

/** «Пора закупить»: остатки ниже минимума — общий чат и подписанные сотрудники */
export async function notifyLowStock(
  items: { name: string; unit: StockUnitCode; quantity: number; minQuantity: number }[],
  where: { warehouseId?: string; warehouseName?: string } = {}
): Promise<void> {
  if (items.length === 0) return;
  const e = escapeHtml;
  const lines = items.map((i) => `• ${e(i.name)}: осталось ${formatQty(i.quantity, i.unit)} (минимум ${formatQty(i.minQuantity, i.unit)})`);
  const title = where.warehouseName ? `<b>⚠️ Пора закупить — ${e(where.warehouseName)}</b>` : "<b>⚠️ Пора закупить</b>";
  const link = `${getSiteUrl()}/admin/stock?tab=buy${where.warehouseId ? `&wh=${encodeURIComponent(where.warehouseId)}` : ""}`;
  const text = [title, ...lines, "", link].join("\n");
  const to = await recipients("lowStock");
  try {
    await sendTelegramMessage(text, to.chats);
    await logNotification("TELEGRAM", "STATUS_CHANGED", { lowStock: items.map((i) => i.name), text }, "SENT");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[notifications] telegram low stock failed:", message);
    await logNotification("TELEGRAM", "STATUS_CHANGED", { lowStock: items.map((i) => i.name), text }, "FAILED", message);
  }
  const plain = text.replace(/<[^>]+>/g, "");
  for (const email of to.emails) {
    try {
      await getEmailProvider().send({
        to: email,
        subject: `Пора закупить${where.warehouseName ? ` (${where.warehouseName})` : ""}: ${items.map((i) => i.name).join(", ")}`.slice(0, 150),
        text: plain,
        html: `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap;">${text}</pre>`,
      });
      await logNotification("EMAIL", "STATUS_CHANGED", { lowStock: items.map((i) => i.name), to: email }, "SENT");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await logNotification("EMAIL", "STATUS_CHANGED", { lowStock: items.map((i) => i.name), to: email }, "FAILED", message);
    }
  }
}

/**
 * Личное сообщение конкретным сотрудникам (Telegram и e-mail из «Мои
 * уведомления»): заявки склада ответственному, решение — автору заявки.
 * text — HTML для Telegram (<b>, <i>), в письме теги убираются.
 */
export async function notifyUsers(userIds: string[], subject: string, text: string): Promise<void> {
  if (userIds.length === 0) return;
  const users = await prisma.user.findMany({
    where: { id: { in: userIds }, isActive: true },
    select: { telegramChatId: true, notifyEmail: true },
  });
  const chats = users.map((u) => u.telegramChatId).filter((c): c is string => !!c);
  if (chats.length && telegramConfigured()) {
    for (const chatId of chats) {
      try {
        await sendTelegramTo(chatId, text);
      } catch (error) {
        console.error("[notifications] telegram to staff failed:", error instanceof Error ? error.message : error);
      }
    }
  }
  const plain = text.replace(/<[^>]+>/g, "");
  for (const email of users.map((u) => u.notifyEmail).filter((m): m is string => !!m)) {
    try {
      await getEmailProvider().send({
        to: email,
        subject: subject.slice(0, 150),
        text: plain,
        html: `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap;">${text}</pre>`,
      });
    } catch (error) {
      console.error("[notifications] email to staff failed:", error instanceof Error ? error.message : error);
    }
  }
}
