"use server";

import { prisma } from "@/lib/prisma";
import { orderingStatus, parseOrderHours, type OrderingStatus } from "@/lib/order-hours";

/** Принимает ли сайт заказы сейчас (для корзины и оформления; без входа) */
export async function getOrderingStatus(): Promise<OrderingStatus> {
  const settings = await prisma.settings.findUnique({ where: { id: "main" }, select: { orderHours: true } });
  return orderingStatus(parseOrderHours(settings?.orderHours));
}
