"use server";

import { audit, auditName } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { adjustStock, checkLowStock } from "@/lib/stock";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import { normalizeStockName, UNIT_LABELS } from "@/lib/stock-calc";
import { toNumber } from "@/lib/format";
import { flattenZodError, recipeSchema, stockAdjustSchema, stockItemSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";

function done() {
  revalidatePath("/admin/stock");
}

/** Рецепт или позиция склада изменились — пересчитать, какие товары видны на сайте */
async function doneWithSite() {
  done();
  await refreshStockVisibility();
}

/** Создать или изменить позицию склада (администратор) */
export async function saveStockItem(id: string | null, raw: unknown): Promise<ActionResult> {
  const me = await requireAdmin();
  const parsed = stockItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  // Дубли запрещены: «Моцарелла» и «моцарелла » — одна позиция
  const others = await prisma.stockItem.findMany({ where: id ? { NOT: { id } } : {}, select: { name: true } });
  if (others.some((o) => normalizeStockName(o.name) === normalizeStockName(d.name))) {
    return { ok: false, error: "Такая позиция уже есть на складе", fieldErrors: { name: "Такая позиция уже есть — сделайте по ней приход" } };
  }
  const data = { name: d.name, section: d.section || null, unit: d.unit, minQuantity: d.minQuantity, isActive: d.isActive, note: d.note || null };
  if (id) {
    await prisma.stockItem.update({ where: { id }, data });
    await checkLowStock([id]);
  } else {
    const item = await prisma.stockItem.create({ data });
    if (d.initialQuantity) await adjustStock(item.id, "INVENTORY", d.initialQuantity, "Начальный остаток", me.name);
  }
  await audit(me, { section: "stock", action: id ? "update" : "create", summary: `${id ? "Изменена" : "Добавлена"} позиция склада «${d.name}»${!id && d.initialQuantity ? `, остаток ${d.initialQuantity}` : ""}${d.minQuantity != null ? `, минимум ${d.minQuantity}` : ""}`, entityId: id });
  await doneWithSite();
  return { ok: true };
}

/** Удалить можно только позицию без движений; с историей — скрыть */
export async function deleteStockItem(id: string): Promise<ActionResult> {
  const me = await requireAdmin();
  const [moves, recipes] = await Promise.all([
    prisma.stockMovement.count({ where: { stockItemId: id } }),
    prisma.recipeLine.count({ where: { stockItemId: id } }),
  ]);
  if (moves > 0) return { ok: false, error: "У позиции есть история движений — её можно только скрыть (выключить «Используется»)." };
  if (recipes > 0) return { ok: false, error: "Позиция есть в рецептах товаров — сначала уберите её из рецептов." };
  await audit(me, { section: "stock", action: "delete", summary: `Удалена позиция склада ${await auditName.stockItem(id)}`, entityId: id });
  await prisma.stockItem.delete({ where: { id } });
  await doneWithSite();
  return { ok: true };
}

/** Приход, списание, инвентаризация (администратор и менеджер зала) */
export async function adjustStockItem(id: string, raw: unknown): Promise<ActionResult> {
  const staff = await requireAdmin();
  const parsed = stockAdjustSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const result = await adjustStock(id, parsed.data.type, parsed.data.amount, parsed.data.comment || null, staff.name);
  if (result.ok) {
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, unit: true, quantity: true } });
    const { type, amount, comment } = parsed.data;
    // Точное число (formatQty округляет штуки до целых — в журнале нужна точная цифра)
    const qty = (n: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(n)}${item ? ` ${UNIT_LABELS[item.unit]}` : ""}`;
    const what = type === "RECEIPT" ? `Приход: +${qty(amount)}` : type === "WRITE_OFF" ? `Списание: −${qty(amount)}` : `Инвентаризация: факт ${qty(amount)}`;
    await audit(staff, {
      section: "stock",
      action: "adjust",
      summary: `${what} «${item?.name ?? "?"}»${item ? `, остаток ${qty(toNumber(item.quantity))}` : ""}${comment ? ` — ${comment}` : ""}`,
      entityId: id,
    });
    done();
  }
  return result;
}

/** Рецепт товара для варианта (или для всех вариантов) — администратор */
export async function saveRecipe(productId: string, raw: unknown): Promise<ActionResult> {
  const me = await requireAdmin();
  const parsed = recipeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте рецепт", fieldErrors: flattenZodError(parsed.error) };
  const { variantKey, lines } = parsed.data;
  const ids = new Set(lines.map((l) => l.stockItemId));
  if (ids.size !== lines.length) return { ok: false, error: "Одна и та же позиция склада указана дважды" };
  const found = await prisma.stockItem.count({ where: { id: { in: [...ids] } } });
  if (found !== ids.size) return { ok: false, error: "Позиция склада не найдена — обновите страницу" };
  await prisma.$transaction([
    prisma.recipeLine.deleteMany({ where: { productId, variantKey } }),
    prisma.recipeLine.createMany({ data: lines.map((l) => ({ productId, variantKey, stockItemId: l.stockItemId, quantity: l.quantity })) }),
  ]);
  await audit(me, { section: "stock", action: "recipe", summary: `Изменён рецепт ${await auditName.product(productId)}${variantKey ? ` (вариант ${variantKey})` : ""}: ${lines.length} ингредиентов`, entityId: productId });
  revalidatePath(`/admin/products/${productId}`);
  await doneWithSite();
  return { ok: true };
}

/**
 * Переименовать раздел склада («Сыры» → «Сыры и молочное») у всех позиций.
 * Новое имя уже есть — разделы объединяются; пустое — позиции «Без раздела».
 */
export async function renameStockSection(from: string, to: string): Promise<ActionResult & { count?: number }> {
  const me = await requireAdmin();
  const source = from.trim();
  const target = to.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!source) return { ok: false, error: "Раздел не выбран" };
  if (source === target) return { ok: true, count: 0 };
  const { count } = await prisma.stockItem.updateMany({ where: { section: source }, data: { section: target || null } });
  if (count === 0) return { ok: false, error: "Раздел не найден — обновите страницу" };
  await audit(me, {
    section: "stock",
    action: "update",
    summary: target ? `Раздел склада «${source}» переименован в «${target}» (позиций: ${count})` : `Раздел склада «${source}» удалён, позиции без раздела (${count})`,
  });
  done();
  return { ok: true, count };
}
