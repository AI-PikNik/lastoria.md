"use server";

import { prisma } from "@/lib/prisma";
import { receiptLocation } from "@/lib/locations";
import { requireModule } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { orderNumber } from "@/lib/notifications";
import { getSettings } from "@/lib/settings";
import { receiptCopies, receiptDocuments } from "@/lib/receipt-html";
import { getSiteUrl } from "@/lib/site-url";
import { localizedPath } from "@/lib/i18n/locales";
import type { ActionResult } from "@/lib/action-result";

/** Отметка в истории заказа: чек отправлен на печать (кем и когда) */
export async function recordReceiptPrint(orderId: string, auto = false): Promise<ActionResult> {
  const staff = await requireModule("orders", "EDIT");
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
  if (!order) return { ok: false, error: "Заказ не найден" };
  const printed = await prisma.orderEvent.count({ where: { orderId, note: { startsWith: "Чек" } } });
  await prisma.orderEvent.create({
    data: {
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      actor: "ADMIN",
      note: `${printed > 0 ? "Чек напечатан повторно" : "Чек напечатан"}${auto ? " (автопечать)" : ""}: ${staff.name}`,
    },
  });
  // Повторная печать — в журнал действий (первая и так видна в истории заказа)
  if (printed > 0) await audit(staff, { section: "orders", action: "reprint", summary: `Чек заказа № ${orderNumber(order)} напечатан повторно`, entityId: orderId });
  return { ok: true };
}

/**
 * HTML чека для печати без окна (Open ESC/POS, ссылка print-intent):
 * размеры в точках принтера 203 dpi, протяжка ленты перед обрезкой.
 */
export async function getReceiptPrintHtml(orderId: string): Promise<{ ok: boolean; pages?: string[]; error?: string }> {
  const staff = await requireModule("orders", "VIEW");
  const [order, settings] = await Promise.all([
    prisma.order.findUnique({ where: { id: orderId }, include: { items: true } }),
    getSettings(),
  ]);
  if (!order) return { ok: false, error: "Заказ не найден" };
  const pages = receiptDocuments(
    {
      order,
      restaurantName: settings.restaurantName,
      restaurantPhone: settings.restaurantPhone,
      receiptFooter: settings.receiptFooter,
      staffName: staff.name,
      number: orderNumber(order),
      printedAt: new Date(),
      trackUrl: `${getSiteUrl()}${localizedPath(order.locale, `/order/${order.publicToken}`)}`,
      location: await receiptLocation(order.locationId),
    },
    settings.receiptWidth === 58 ? 58 : 80,
    settings.receiptShiftMm ?? 0,
    receiptCopies(settings.receiptClientCopy)
  );
  return { ok: true, pages };
}
