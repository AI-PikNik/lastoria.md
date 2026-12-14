import "server-only";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { CONFIRMED_STATUSES } from "@/lib/constants";
import { parseVariants } from "@/lib/variants";
import { orderConsumption, round3, stockDiff, type RecipeLineLite } from "@/lib/stock-calc";
import { notifyLowStock } from "@/lib/notifications";

/**
 * Привести списание по заказу к нужному: подтверждённый заказ списывает
 * ингредиенты по рецептам, отменённый (или ещё не подтверждённый) — ничего.
 * Повторный вызов ничего не меняет, поэтому вызывается после любого
 * изменения заказа: подтверждение, отмена, правка состава.
 */
export async function syncOrderStock(orderId: string, userName?: string | null): Promise<void> {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: { select: { sliceCount: true, variants: true } } } } },
    });
    if (!order) return;

    const productIds = [...new Set(order.items.map((i) => i.productId).filter((id): id is string => !!id))];
    const lines: RecipeLineLite[] = (
      await prisma.recipeLine.findMany({ where: { productId: { in: productIds } } })
    ).map((l) => ({ productId: l.productId, variantKey: l.variantKey, stockItemId: l.stockItemId, quantity: toNumber(l.quantity) }));

    const desired = CONFIRMED_STATUSES.includes(order.status)
      ? orderConsumption(
          order.items.map((item) => {
            const snapshotKey = (item.variantSnapshot as { key?: string } | null)?.key ?? null;
            // Старые позиции без ключа варианта — базовый рецепт или первый вариант
            const variantKey = snapshotKey ?? (item.product ? (parseVariants(item.product.variants)[0]?.key ?? null) : null);
            return { productId: item.productId, variantKey, qty: item.qty, isSlice: item.isSlice, sliceCount: item.product?.sliceCount };
          }),
          lines
        )
      : new Map<string, number>();

    const movements = await prisma.stockMovement.groupBy({
      by: ["stockItemId"],
      where: { orderId, type: { in: ["ORDER", "ORDER_RETURN"] } },
      _sum: { delta: true },
    });
    const already = new Map(movements.map((m) => [m.stockItemId, -toNumber(m._sum.delta ?? 0)]));
    const diff = stockDiff(desired, already);
    if (diff.size === 0) return;

    const number = order.id.slice(-8).toUpperCase();
    const touched: string[] = [];
    for (const [stockItemId, delta] of diff) {
      const exists = await prisma.stockItem.findUnique({ where: { id: stockItemId }, select: { id: true } });
      if (!exists) continue;
      await prisma.$transaction(async (tx) => {
        const item = await tx.stockItem.update({ where: { id: stockItemId }, data: { quantity: { increment: delta } } });
        await tx.stockMovement.create({
          data: {
            stockItemId,
            type: delta < 0 ? "ORDER" : "ORDER_RETURN",
            delta,
            balanceAfter: item.quantity,
            orderId,
            userName: userName ?? null,
            comment: `Заказ № ${number}${order.status === "CANCELLED" ? " отменён" : delta > 0 ? " изменён" : ""}`,
          },
        });
      });
      touched.push(stockItemId);
    }
    await checkLowStock(touched);
    // Остатки изменились — товар мог пропасть с сайта или вернуться
    await refreshStockVisibility();
  } catch (error) {
    // Склад не должен мешать работе с заказом — ошибку только пишем в журнал сервера
    console.error("[stock] sync failed for order", orderId, error);
  }
}

export type ManualStockType = "RECEIPT" | "WRITE_OFF" | "INVENTORY";

/** Приход, списание или инвентаризация (фактический остаток) */
export async function adjustStock(
  stockItemId: string,
  type: ManualStockType,
  amount: number,
  comment: string | null,
  userName: string,
  supplier: string | null = null
): Promise<{ ok: boolean; error?: string }> {
  const value = round3(amount);
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.stockItem.findUnique({ where: { id: stockItemId } });
    if (!current) return { ok: false as const, error: "Позиция не найдена" };
    const delta = type === "RECEIPT" ? value : type === "WRITE_OFF" ? -value : round3(value - toNumber(current.quantity));
    if (delta === 0 && type !== "INVENTORY") return { ok: false as const, error: "Количество должно быть больше нуля" };
    const item = await tx.stockItem.update({ where: { id: stockItemId }, data: { quantity: { increment: delta } } });
    await tx.stockMovement.create({
      data: {
        stockItemId,
        type,
        delta,
        balanceAfter: item.quantity,
        userName,
        comment: comment || null,
        supplier: type === "RECEIPT" ? supplier || null : null,
      },
    });
    return { ok: true as const };
  });
  if (result.ok) {
    await checkLowStock([stockItemId]);
    await refreshStockVisibility();
  }
  return result;
}

/**
 * Остаток ниже минимума — одно оповещение «Пора закупить» (повторно — только
 * после пополнения и нового снижения). Пополнили — флаг сбрасывается.
 */
export async function checkLowStock(stockItemIds: string[]): Promise<void> {
  if (stockItemIds.length === 0) return;
  const items = await prisma.stockItem.findMany({ where: { id: { in: stockItemIds }, minQuantity: { not: null } } });
  const low = items.filter((i) => toNumber(i.quantity) < toNumber(i.minQuantity) && !i.lowNotifiedAt && i.isActive);
  const restored = items.filter((i) => toNumber(i.quantity) >= toNumber(i.minQuantity) && i.lowNotifiedAt);
  if (restored.length) {
    await prisma.stockItem.updateMany({ where: { id: { in: restored.map((i) => i.id) } }, data: { lowNotifiedAt: null } });
  }
  if (low.length) {
    await prisma.stockItem.updateMany({ where: { id: { in: low.map((i) => i.id) } }, data: { lowNotifiedAt: new Date() } });
    await notifyLowStock(
      low.map((i) => ({ name: i.name, unit: i.unit, quantity: toNumber(i.quantity), minQuantity: toNumber(i.minQuantity) }))
    );
  }
}
