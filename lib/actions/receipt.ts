"use server";

import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { orderNumber } from "@/lib/notifications";
import type { ActionResult } from "@/lib/action-result";

/** Отметка в истории заказа: чек отправлен на печать (кем и когда) */
export async function recordReceiptPrint(orderId: string, auto = false): Promise<ActionResult> {
  const staff = await requireStaff();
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
  if (printed > 0) await audit(staff, { section: "orders", action: "reprint", summary: `Чек заказа №${orderNumber(order)} напечатан повторно`, entityId: orderId });
  return { ok: true };
}
