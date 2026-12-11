import "server-only";

import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { adminName } from "@/lib/admin-data";
import { chisinauDayStart } from "@/lib/audit-labels";
import { UNIT_LABELS } from "@/lib/stock-calc";
import { FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { exportDateTime, type CsvCell } from "@/lib/export-csv";
import type { OrderStatus } from "@/lib/generated/prisma/client";

export const EXPORT_DATASETS = {
  sales: "Продажи по товарам",
  orders: "Заказы построчно",
  consumption: "Расход ингредиентов",
  movements: "Движения склада",
  stock: "Остатки склада",
} as const;
export type ExportDataset = keyof typeof EXPORT_DATASETS;

export function isExportDataset(value: string): value is ExportDataset {
  return Object.hasOwn(EXPORT_DATASETS, value);
}

export interface ExportQuery {
  from: Date;
  /** Не включая: начало дня после последнего */
  to: Date;
  /** completed — только выполненные; active — все, кроме отменённых */
  status: "completed" | "active";
}

/** Период по Кишинёву: from и to — YYYY-MM-DD включительно (по умолчанию — с 1-го числа по сегодня); до 366 дней */
export function parseExportPeriod(fromRaw: string | null, toRaw: string | null, now: Date = new Date()): { from: Date; to: Date } | null {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau" }).format(now);
  const lastDay = toRaw || today;
  const from = chisinauDayStart(fromRaw || `${today.slice(0, 8)}01`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastDay)) return null;
  // Следующий день после последнего — граница «не включая»
  const next = new Date(`${lastDay}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const to = chisinauDayStart(next.toISOString().slice(0, 10));
  if (!from || !to || to <= from || to.getTime() - from.getTime() > 367 * 86_400_000) return null;
  return { from, to };
}

export interface ExportTable {
  header: string[];
  /** Ключи для JSON (латиница, стабильные — на них настраивается обмен) */
  keys: string[];
  rows: CsvCell[][];
}

function statusWhere(status: ExportQuery["status"]): { in: OrderStatus[] } | { not: OrderStatus } {
  return status === "completed" ? { in: ["COMPLETED"] } : { not: "CANCELLED" };
}

function variantName(snapshot: unknown): string {
  return (snapshot as { name?: string } | null)?.name ?? "";
}

async function productNames(ids: string[]) {
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, slug: true, sku: true, translations: true },
  });
  return new Map(products.map((p) => [p.id, { name: adminName(p.translations, p.slug), sku: p.sku ?? "" }]));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Продажи по товарам: сколько продано и на какую сумму (скидки — отдельно) */
async function sales(q: ExportQuery): Promise<ExportTable> {
  const items = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: q.from, lt: q.to }, status: statusWhere(q.status) } },
    select: { productId: true, nameSnapshot: true, variantSnapshot: true, isSlice: true, qty: true, unitPrice: true, lineTotal: true },
  });
  const names = await productNames([...new Set(items.map((i) => i.productId).filter((id): id is string => !!id))]);
  const groups = new Map<string, { code: string; name: string; variant: string; slice: boolean; qty: number; gross: number; net: number }>();
  for (const item of items) {
    const variant = variantName(item.variantSnapshot);
    const key = `${item.productId ?? item.nameSnapshot}|${variant}|${item.isSlice}`;
    const product = item.productId ? names.get(item.productId) : undefined;
    const entry = groups.get(key) ?? { code: product?.sku ?? "", name: product?.name ?? item.nameSnapshot, variant, slice: item.isSlice, qty: 0, gross: 0, net: 0 };
    entry.qty += item.qty;
    entry.gross += toNumber(item.unitPrice) * item.qty;
    entry.net += toNumber(item.lineTotal);
    groups.set(key, entry);
  }
  const rows = [...groups.values()]
    .sort((a, b) => a.name.localeCompare(b.name, "ru") || a.variant.localeCompare(b.variant, "ru"))
    .map((g) => [g.code, g.name, g.variant, g.slice ? "кусок" : "шт", g.qty, round2(g.gross), round2(g.gross - g.net), round2(g.net)]);
  return {
    header: ["Код", "Товар", "Вариант", "Ед.", "Количество", "Сумма без скидки", "Скидка", "Сумма"],
    keys: ["code", "name", "variant", "unit", "qty", "gross", "discount", "total"],
    rows,
  };
}

/** Заказы построчно: каждая позиция — строка, доставка — отдельной строкой «Доставка» */
async function orders(q: ExportQuery): Promise<ExportTable> {
  const list = await prisma.order.findMany({
    where: { createdAt: { gte: q.from, lt: q.to }, status: statusWhere(q.status) },
    orderBy: { createdAt: "asc" },
    include: { items: true },
  });
  const names = await productNames([...new Set(list.flatMap((o) => o.items.map((i) => i.productId)).filter((id): id is string => !!id))]);
  const rows: CsvCell[][] = [];
  for (const order of list) {
    const base = [
      exportDateTime(order.createdAt),
      order.id.slice(-8).toUpperCase(),
      ORDER_STATUS_LABELS[order.status],
      ORDER_SOURCE_LABELS[order.source],
      FULFILLMENT_LABELS[order.fulfillment],
      PAYMENT_METHOD_LABELS[order.paymentMethod],
    ];
    for (const item of order.items) {
      const product = item.productId ? names.get(item.productId) : undefined;
      const gross = toNumber(item.unitPrice) * item.qty;
      rows.push([
        ...base,
        product?.sku ?? "",
        product?.name ?? item.nameSnapshot,
        variantName(item.variantSnapshot),
        item.isSlice ? "кусок" : "шт",
        item.qty,
        toNumber(item.unitPrice),
        round2(gross - toNumber(item.lineTotal)),
        toNumber(item.lineTotal),
        toNumber(order.total),
      ]);
    }
    if (toNumber(order.deliveryFee) > 0) {
      rows.push([...base, "DELIVERY", "Доставка", order.deliveryZoneName ?? "", "усл", 1, toNumber(order.deliveryFee), 0, toNumber(order.deliveryFee), toNumber(order.total)]);
    }
  }
  return {
    header: ["Дата", "Номер заказа", "Статус", "Источник", "Получение", "Оплата", "Код", "Товар", "Вариант", "Ед.", "Количество", "Цена", "Скидка", "Сумма", "Итого заказа"],
    keys: ["date", "order", "status", "source", "fulfillment", "payment", "code", "name", "variant", "unit", "qty", "price", "discount", "total", "orderTotal"],
    rows,
  };
}

/**
 * Расход ингредиентов по заказам за период — из складского журнала: при
 * подтверждении заказа расход списывается по рецептам, при отмене или
 * изменении — возвращается. Те же цифры, что и в остатках на сайте.
 */
async function consumption(q: ExportQuery): Promise<ExportTable> {
  const moves = await prisma.stockMovement.groupBy({
    by: ["stockItemId", "type"],
    where: { createdAt: { gte: q.from, lt: q.to }, type: { in: ["ORDER", "ORDER_RETURN", "WRITE_OFF"] } },
    _sum: { delta: true },
  });
  const items = await prisma.stockItem.findMany({ where: { id: { in: [...new Set(moves.map((m) => m.stockItemId))] } } });
  const sum = (id: string, types: string[]) =>
    -moves.filter((m) => m.stockItemId === id && types.includes(m.type)).reduce((s, m) => s + toNumber(m._sum.delta ?? 0), 0);
  const rows = items
    .sort((a, b) => (a.section ?? "").localeCompare(b.section ?? "", "ru") || a.name.localeCompare(b.name, "ru"))
    .map((i) => {
      const byOrders = Math.round(sum(i.id, ["ORDER", "ORDER_RETURN"]) * 1000) / 1000;
      const writeOff = Math.round(sum(i.id, ["WRITE_OFF"]) * 1000) / 1000;
      return [i.externalCode ?? "", i.name, i.section ?? "", UNIT_LABELS[i.unit], byOrders, writeOff, Math.round((byOrders + writeOff) * 1000) / 1000];
    });
  return {
    header: ["Код", "Позиция", "Раздел", "Ед.", "Расход по заказам", "Списание", "Всего расход"],
    keys: ["code", "name", "section", "unit", "orders", "writeOff", "total"],
    rows,
  };
}

const MOVE_LABELS: Record<string, string> = {
  RECEIPT: "Приход",
  WRITE_OFF: "Списание",
  INVENTORY: "Инвентаризация",
  ORDER: "Расход по заказу",
  ORDER_RETURN: "Возврат по заказу",
};

async function movements(q: ExportQuery): Promise<ExportTable> {
  const list = await prisma.stockMovement.findMany({
    where: { createdAt: { gte: q.from, lt: q.to } },
    orderBy: { createdAt: "asc" },
    include: { stockItem: { select: { name: true, unit: true, externalCode: true } } },
  });
  return {
    header: ["Дата", "Код", "Позиция", "Ед.", "Операция", "Изменение", "Остаток после", "Поставщик", "Кто", "Комментарий", "Номер заказа"],
    keys: ["date", "code", "name", "unit", "type", "delta", "balance", "supplier", "user", "comment", "order"],
    rows: list.map((m) => [
      exportDateTime(m.createdAt),
      m.stockItem.externalCode ?? "",
      m.stockItem.name,
      UNIT_LABELS[m.stockItem.unit],
      MOVE_LABELS[m.type] ?? m.type,
      toNumber(m.delta),
      toNumber(m.balanceAfter),
      m.supplier ?? "",
      m.userName ?? "",
      m.comment ?? "",
      m.orderId ? m.orderId.slice(-8).toUpperCase() : "",
    ]),
  };
}

async function stock(): Promise<ExportTable> {
  const items = await prisma.stockItem.findMany({ orderBy: [{ section: "asc" }, { name: "asc" }] });
  return {
    header: ["Код", "Позиция", "Раздел", "Ед.", "Остаток", "Минимум", "Используется"],
    keys: ["code", "name", "section", "unit", "quantity", "minQuantity", "active"],
    rows: items.map((i) => [
      i.externalCode ?? "",
      i.name,
      i.section ?? "",
      UNIT_LABELS[i.unit],
      toNumber(i.quantity),
      i.minQuantity != null ? toNumber(i.minQuantity) : null,
      i.isActive ? "да" : "нет",
    ]),
  };
}

export async function buildExport(dataset: ExportDataset, q: ExportQuery): Promise<ExportTable> {
  switch (dataset) {
    case "sales":
      return sales(q);
    case "orders":
      return orders(q);
    case "consumption":
      return consumption(q);
    case "movements":
      return movements(q);
    case "stock":
      return stock();
  }
}

/** JSON: массив объектов с латинскими ключами */
export function tableToJson(table: ExportTable): Record<string, CsvCell>[] {
  return table.rows.map((row) => Object.fromEntries(table.keys.map((k, i) => [k, row[i] ?? null])));
}
