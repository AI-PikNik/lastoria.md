import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";

/**
 * Склады. Каждое заведение привязано к складу (несколько заведений могут делить
 * один склад). Заказ списывает ингредиенты со склада своего заведения; заказ без
 * заведения и заведение без склада — с основного склада.
 */
export const MAIN_WAREHOUSE_ID = "wh_main";

export interface WarehouseInfo {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
}

export const getWarehouses = cache(async (): Promise<WarehouseInfo[]> => {
  const rows = await prisma.warehouse.findMany({ orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] });
  return rows.map((w) => ({ id: w.id, name: w.name, isDefault: w.isDefault, isActive: w.isActive }));
});

/** Основной склад: отмеченный основным и работающий, иначе первый работающий */
export async function defaultWarehouseId(): Promise<string> {
  const list = await getWarehouses();
  return (list.find((w) => w.isDefault && w.isActive) ?? list.find((w) => w.isActive) ?? list[0])?.id ?? MAIN_WAREHOUSE_ID;
}

/** Склад заведения (или основной) */
export async function warehouseForLocation(locationId: string | null | undefined): Promise<string> {
  if (locationId) {
    const location = await prisma.location.findUnique({
      where: { id: locationId },
      select: { warehouse: { select: { id: true, isActive: true } } },
    });
    if (location?.warehouse?.isActive) return location.warehouse.id;
  }
  return defaultWarehouseId();
}

/** Остатки склада: позиция → { остаток, минимум } (позиции без записи — 0) */
export async function warehouseBalances(warehouseId: string): Promise<Map<string, { quantity: number; minQuantity: number | null }>> {
  const rows = await prisma.warehouseStock.findMany({ where: { warehouseId } });
  return new Map(rows.map((r) => [r.stockItemId, { quantity: toNumber(r.quantity), minQuantity: r.minQuantity != null ? toNumber(r.minQuantity) : null }]));
}

/**
 * Склады, по которым решается, видно ли товар на сайте: работающие склады, к
 * которым привязано хотя бы одно работающее заведение, и основной склад.
 */
export async function siteWarehouseIds(): Promise<string[]> {
  const [warehouses, locations, main] = await Promise.all([
    prisma.warehouse.findMany({ where: { isActive: true }, select: { id: true } }),
    prisma.location.findMany({ where: { isActive: true, warehouseId: { not: null } }, select: { warehouseId: true } }),
    defaultWarehouseId(),
  ]);
  const served = new Set(locations.map((l) => l.warehouseId!));
  const ids = warehouses.map((w) => w.id).filter((id) => served.has(id) || id === main);
  return ids.length ? ids : [main];
}

/** Остатки всех указанных складов: склад → (позиция → остаток) */
export async function stockByWarehouse(warehouseIds: string[]): Promise<Map<string, Map<string, number>>> {
  const rows = await prisma.warehouseStock.findMany({ where: { warehouseId: { in: warehouseIds } }, select: { warehouseId: true, stockItemId: true, quantity: true } });
  const out = new Map<string, Map<string, number>>(warehouseIds.map((id) => [id, new Map()]));
  for (const r of rows) out.get(r.warehouseId)?.set(r.stockItemId, toNumber(r.quantity));
  return out;
}
