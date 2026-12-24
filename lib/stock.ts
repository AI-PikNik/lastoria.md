import "server-only";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { CONFIRMED_STATUSES } from "@/lib/constants";
import { parseVariants } from "@/lib/variants";
import { orderConsumption, round3, stockDiff, type RecipeLineLite, type StockUnitCode } from "@/lib/stock-calc";
import { notifyLowStock } from "@/lib/notifications";
import { getWarehouses, warehouseForLocation } from "@/lib/warehouses";
import type { Prisma } from "@/lib/generated/prisma/client";

/** Ключ «склад|позиция» для расчёта разницы списаний */
const key = (warehouseId: string, stockItemId: string) => `${warehouseId}|${stockItemId}`;
const unkey = (k: string) => k.split("|") as [string, string];

/** Изменить остаток позиции на складе (создаёт запись остатка, если её не было) */
async function bump(tx: Prisma.TransactionClient, warehouseId: string, stockItemId: string, delta: number) {
  return tx.warehouseStock.upsert({
    where: { warehouseId_stockItemId: { warehouseId, stockItemId } },
    create: { warehouseId, stockItemId, quantity: delta },
    update: { quantity: { increment: delta } },
  });
}

/**
 * Привести списание по заказу к нужному: подтверждённый заказ списывает
 * ингредиенты по рецептам со склада своего заведения, отменённый (или ещё не
 * подтверждённый) — ничего. Если заказ передали другому заведению, списанное
 * возвращается на прежний склад и списывается с нового. Повторный вызов ничего
 * не меняет, поэтому вызывается после любого изменения заказа.
 */
export async function syncOrderStock(orderId: string, userName?: string | null): Promise<void> {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: { select: { sliceCount: true, variants: true } } } } },
    });
    if (!order) return;
    const warehouseId = await warehouseForLocation(order.locationId);

    const productIds = [...new Set(order.items.map((i) => i.productId).filter((id): id is string => !!id))];
    const lines: RecipeLineLite[] = (
      await prisma.recipeLine.findMany({ where: { productId: { in: productIds } } })
    ).map((l) => ({ productId: l.productId, variantKey: l.variantKey, stockItemId: l.stockItemId, quantity: toNumber(l.quantity) }));

    const consumption = CONFIRMED_STATUSES.includes(order.status)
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
    const desired = new Map([...consumption].map(([itemId, qty]) => [key(warehouseId, itemId), qty]));

    const movements = await prisma.stockMovement.groupBy({
      by: ["warehouseId", "stockItemId"],
      where: { orderId, type: { in: ["ORDER", "ORDER_RETURN"] } },
      _sum: { delta: true },
    });
    const already = new Map(movements.map((m) => [key(m.warehouseId, m.stockItemId), -toNumber(m._sum.delta ?? 0)]));
    const diff = stockDiff(desired, already);
    if (diff.size === 0) return;

    const number = order.id.slice(-8).toUpperCase();
    const touched = new Map<string, string[]>();
    for (const [k, delta] of diff) {
      const [wh, stockItemId] = unkey(k);
      const exists = await prisma.stockItem.findUnique({ where: { id: stockItemId }, select: { id: true } });
      if (!exists) continue;
      await prisma.$transaction(async (tx) => {
        const balance = await bump(tx, wh, stockItemId, delta);
        await tx.stockMovement.create({
          data: {
            stockItemId,
            warehouseId: wh,
            type: delta < 0 ? "ORDER" : "ORDER_RETURN",
            delta,
            balanceAfter: balance.quantity,
            orderId,
            userName: userName ?? null,
            comment: `Заказ № ${number}${order.status === "CANCELLED" ? " отменён" : delta > 0 ? " изменён" : ""}`,
          },
        });
      });
      touched.set(wh, [...(touched.get(wh) ?? []), stockItemId]);
    }
    for (const [wh, ids] of touched) await checkLowStock(wh, ids);
    // Остатки изменились — товар мог пропасть с сайта или вернуться
    await refreshStockVisibility();
  } catch (error) {
    // Склад не должен мешать работе с заказом — ошибку только пишем в журнал сервера
    console.error("[stock] sync failed for order", orderId, error);
  }
}

export type ManualStockType = "RECEIPT" | "WRITE_OFF" | "INVENTORY";

/** Приход, списание или инвентаризация (фактический остаток) на складе */
export async function adjustStock(
  warehouseId: string,
  stockItemId: string,
  type: ManualStockType,
  amount: number,
  comment: string | null,
  userName: string,
  supplier: string | null = null
): Promise<{ ok: boolean; error?: string }> {
  const value = round3(amount);
  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.stockItem.findUnique({ where: { id: stockItemId }, select: { id: true } });
    if (!item) return { ok: false as const, error: "Позиция не найдена" };
    const current = await tx.warehouseStock.findUnique({ where: { warehouseId_stockItemId: { warehouseId, stockItemId } } });
    const delta = type === "RECEIPT" ? value : type === "WRITE_OFF" ? -value : round3(value - toNumber(current?.quantity ?? 0));
    if (delta === 0 && type !== "INVENTORY") return { ok: false as const, error: "Количество должно быть больше нуля" };
    const balance = await bump(tx, warehouseId, stockItemId, delta);
    await tx.stockMovement.create({
      data: {
        stockItemId,
        warehouseId,
        type,
        delta,
        balanceAfter: balance.quantity,
        userName,
        comment: comment || null,
        supplier: type === "RECEIPT" ? supplier || null : null,
      },
    });
    return { ok: true as const };
  });
  if (result.ok) {
    await checkLowStock(warehouseId, [stockItemId]);
    await refreshStockVisibility();
  }
  return result;
}

/** Перемещение между складами: расход на одном, приход на другом — одной операцией */
export async function transferStock(
  fromWarehouseId: string,
  toWarehouseId: string,
  stockItemId: string,
  amount: number,
  comment: string | null,
  userName: string
): Promise<{ ok: boolean; error?: string }> {
  const value = round3(amount);
  if (!(value > 0)) return { ok: false, error: "Количество должно быть больше нуля" };
  if (fromWarehouseId === toWarehouseId) return { ok: false, error: "Выберите другой склад" };
  const warehouses = await getWarehouses();
  const from = warehouses.find((w) => w.id === fromWarehouseId);
  const to = warehouses.find((w) => w.id === toWarehouseId);
  if (!from || !to || !to.isActive) return { ok: false, error: "Склад не найден" };
  await prisma.$transaction(async (tx) => {
    const out = await bump(tx, fromWarehouseId, stockItemId, -value);
    const inn = await bump(tx, toWarehouseId, stockItemId, value);
    const note = (direction: string) => [direction, comment].filter(Boolean).join(" · ");
    await tx.stockMovement.create({
      data: { stockItemId, warehouseId: fromWarehouseId, type: "TRANSFER_OUT", delta: -value, balanceAfter: out.quantity, userName, comment: note(`→ ${to.name}`) },
    });
    await tx.stockMovement.create({
      data: { stockItemId, warehouseId: toWarehouseId, type: "TRANSFER_IN", delta: value, balanceAfter: inn.quantity, userName, comment: note(`← ${from.name}`) },
    });
  });
  await checkLowStock(fromWarehouseId, [stockItemId]);
  await checkLowStock(toWarehouseId, [stockItemId]);
  await refreshStockVisibility();
  return { ok: true };
}

/**
 * Остаток ниже минимума на складе — одно оповещение «Пора закупить» (повторно —
 * только после пополнения и нового снижения). Пополнили — флаг сбрасывается.
 */
export async function checkLowStock(warehouseId: string, stockItemIds: string[]): Promise<void> {
  if (stockItemIds.length === 0) return;
  const rows = await prisma.warehouseStock.findMany({
    where: { warehouseId, stockItemId: { in: stockItemIds }, minQuantity: { not: null } },
    include: { stockItem: { select: { name: true, unit: true, isActive: true } } },
  });
  const low = rows.filter((r) => toNumber(r.quantity) < toNumber(r.minQuantity) && !r.lowNotifiedAt && r.stockItem.isActive);
  const restored = rows.filter((r) => toNumber(r.quantity) >= toNumber(r.minQuantity) && r.lowNotifiedAt);
  if (restored.length) {
    await prisma.warehouseStock.updateMany({ where: { warehouseId, stockItemId: { in: restored.map((r) => r.stockItemId) } }, data: { lowNotifiedAt: null } });
  }
  if (low.length) {
    await prisma.warehouseStock.updateMany({ where: { warehouseId, stockItemId: { in: low.map((r) => r.stockItemId) } }, data: { lowNotifiedAt: new Date() } });
    const warehouses = await getWarehouses();
    // Название склада — только когда складов несколько
    const name = warehouses.filter((w) => w.isActive).length > 1 ? warehouses.find((w) => w.id === warehouseId)?.name : undefined;
    await notifyLowStock(
      low.map((r) => ({ name: r.stockItem.name, unit: r.stockItem.unit, quantity: toNumber(r.quantity), minQuantity: toNumber(r.minQuantity) })),
      { warehouseId, warehouseName: name }
    );
  }
}

/**
 * Смена единицы измерения позиции. Остатки и минимумы на всех складах, рецепты,
 * история журнала и ожидающие заявки пересчитываются множителем (кг → г: ×1000;
 * единица выбрана по ошибке: ×1), чтобы все числа остались в одной единице.
 * В журнал каждого склада с остатком — запись «Смена единицы».
 */
export async function changeStockItemUnit(
  stockItemId: string,
  newUnit: StockUnitCode,
  factor: number,
  comment: string,
  userName: string
): Promise<{ ok: true; oldUnit: StockUnitCode } | { ok: false; error: string }> {
  const item = await prisma.stockItem.findUnique({ where: { id: stockItemId }, select: { unit: true } });
  if (!item) return { ok: false, error: "Позиция не найдена" };
  if (item.unit === newUnit) return { ok: false, error: "У позиции уже эта единица" };
  if (!(factor > 0) || factor > 1_000_000) return { ok: false, error: "Множитель должен быть больше нуля" };
  const oldUnit = item.unit as StockUnitCode;

  const touched: string[] = [];
  await prisma.$transaction(async (tx) => {
    await tx.stockItem.update({ where: { id: stockItemId }, data: { unit: newUnit } });
    if (factor !== 1) {
      // round(…, 3) — столько знаков хранит база
      await tx.$executeRaw`UPDATE "warehouse_stock" SET "quantity" = round("quantity" * ${factor}::numeric, 3), "minQuantity" = round("minQuantity" * ${factor}::numeric, 3) WHERE "stockItemId" = ${stockItemId}`;
      await tx.$executeRaw`UPDATE "recipe_lines" SET "quantity" = round("quantity" * ${factor}::numeric, 3) WHERE "stockItemId" = ${stockItemId}`;
      await tx.$executeRaw`UPDATE "stock_movements" SET "delta" = round("delta" * ${factor}::numeric, 3), "balanceAfter" = round("balanceAfter" * ${factor}::numeric, 3) WHERE "stockItemId" = ${stockItemId}`;
      await tx.$executeRaw`UPDATE "stock_requests" SET "amount" = round("amount" * ${factor}::numeric, 3), "quantityAtRequest" = round("quantityAtRequest" * ${factor}::numeric, 3) WHERE "stockItemId" = ${stockItemId} AND "status" = 'PENDING' AND "type" <> 'UNIT_CHANGE'`;
    }
    const balances = await tx.warehouseStock.findMany({ where: { stockItemId }, select: { warehouseId: true, quantity: true } });
    for (const b of balances) {
      touched.push(b.warehouseId);
      await tx.stockMovement.create({
        data: { stockItemId, warehouseId: b.warehouseId, type: "UNIT_CHANGE", delta: 0, balanceAfter: b.quantity, userName, comment },
      });
    }
  });
  for (const wh of touched) await checkLowStock(wh, [stockItemId]);
  await refreshStockVisibility();
  return { ok: true, oldUnit };
}
