"use server";

import { audit, auditName } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAnyModule, requireModule } from "@/lib/auth-guard";
import { adjustStock, changeStockItemUnit, checkLowStock, transferStock } from "@/lib/stock";
import { defaultWarehouseId, getWarehouses } from "@/lib/warehouses";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import { needsStockApproval, normalizeStockName, parseApprovalTypes, UNIT_LABELS, type ManualStockOp, type StockUnitCode } from "@/lib/stock-calc";
import { getStockPolicy } from "@/lib/stock-approval";
import { notifyUsers } from "@/lib/notifications";
import { getSiteUrl } from "@/lib/site-url";
import { isSuperAdmin } from "@/lib/roles";
import type { StaffUser } from "@/lib/auth-guard";
import { toNumber } from "@/lib/format";
import { flattenZodError, recipeSchema, stockAdjustSchema, stockItemSchema, stockUnitChangeSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";

function done() {
  revalidatePath("/admin/stock");
}

/** Склад операции: существующий и работающий; не указан — основной */
async function resolveWarehouse(id: unknown, { requireActive = true } = {}): Promise<{ id: string; name: string } | null> {
  const list = await getWarehouses();
  const wanted = typeof id === "string" && id ? id : await defaultWarehouseId();
  const found = list.find((w) => w.id === wanted);
  if (!found || (requireActive && !found.isActive)) return null;
  return { id: found.id, name: found.name };
}

/** «· Склад X» для журнала, когда складов несколько */
async function whereText(warehouseId: string): Promise<string> {
  const list = await getWarehouses();
  if (list.length < 2) return "";
  const w = list.find((x) => x.id === warehouseId);
  return w ? ` (${w.name})` : "";
}

/** Остаток позиции на складе */
async function balanceOf(warehouseId: string, stockItemId: string): Promise<number> {
  const row = await prisma.warehouseStock.findUnique({ where: { warehouseId_stockItemId: { warehouseId, stockItemId } }, select: { quantity: true } });
  return toNumber(row?.quantity ?? 0);
}

/** Рецепт или позиция склада изменились — пересчитать, какие товары видны на сайте */
async function doneWithSite() {
  done();
  await refreshStockVisibility();
}

/** Создать или изменить позицию склада (администратор) */
export async function saveStockItem(id: string | null, raw: unknown, warehouse?: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const wh = await resolveWarehouse(warehouse, { requireActive: false });
  if (!wh) return { ok: false, error: "Склад не найден — обновите страницу" };
  const parsed = stockItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  // Дубли запрещены: «Моцарелла» и «моцарелла » — одна позиция
  const others = await prisma.stockItem.findMany({ where: id ? { NOT: { id } } : {}, select: { name: true } });
  if (others.some((o) => normalizeStockName(o.name) === normalizeStockName(d.name))) {
    return { ok: false, error: "Такая позиция уже есть на складе", fieldErrors: { name: "Такая позиция уже есть — сделайте по ней приход" } };
  }
  // Название, раздел, единица — общие для всех складов; минимум — у выбранного склада
  const data = {
    name: d.name,
    section: d.section || null,
    unit: d.unit,
    isActive: d.isActive,
    note: d.note || null,
    externalCode: d.externalCode || null,
  };
  const setMin = (stockItemId: string) =>
    prisma.warehouseStock.upsert({
      where: { warehouseId_stockItemId: { warehouseId: wh.id, stockItemId } },
      create: { warehouseId: wh.id, stockItemId, minQuantity: d.minQuantity },
      update: { minQuantity: d.minQuantity },
    });
  if (id) {
    // Единица меняется только через «Изменить единицу» (с пересчётом и подтверждением)
    const { unit: _unit, ...rest } = data;
    void _unit;
    await prisma.stockItem.update({ where: { id }, data: rest });
    await setMin(id);
    await checkLowStock(wh.id, [id]);
  } else {
    const item = await prisma.stockItem.create({ data });
    await setMin(item.id);
    if (d.initialQuantity) {
      // Начальный остаток — это инвентаризация: у неответственного сотрудника он уходит на подтверждение
      if (needsStockApproval(await getStockPolicy(), me.id, "INVENTORY")) {
        await createStockRequest(me, wh.id, item.id, "INVENTORY", d.initialQuantity, "Начальный остаток", null);
      } else {
        await adjustStock(wh.id, item.id, "INVENTORY", d.initialQuantity, "Начальный остаток", me.name);
      }
    }
  }
  await audit(me, { section: "stock", action: id ? "update" : "create", summary: `${id ? "Изменена" : "Добавлена"} позиция склада «${d.name}»${!id && d.initialQuantity ? `, остаток ${d.initialQuantity}` : ""}${d.minQuantity != null ? `, минимум ${d.minQuantity}` : ""}${await whereText(wh.id)}`, entityId: id });
  await doneWithSite();
  return { ok: true };
}

/** Удалить можно только позицию без движений; с историей — скрыть */
export async function deleteStockItem(id: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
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

const OP_TITLES: Record<ManualStockOp, string> = { RECEIPT: "Приход", WRITE_OFF: "Списание", INVENTORY: "Инвентаризация" };

/** Точное число с единицей (formatQty округляет штуки до целых — в журнале нужна точная цифра) */
function qtyText(n: number, unit?: keyof typeof UNIT_LABELS) {
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(n)}${unit ? ` ${UNIT_LABELS[unit]}` : ""}`;
}

function opText(type: ManualStockOp, amount: number, unit?: keyof typeof UNIT_LABELS) {
  return type === "RECEIPT" ? `Приход: +${qtyText(amount, unit)}` : type === "WRITE_OFF" ? `Списание: −${qtyText(amount, unit)}` : `Инвентаризация: факт ${qtyText(amount, unit)}`;
}

/**
 * Приход, списание, инвентаризация (администратор и менеджер зала). Если
 * назначен ответственный за склад, а сотрудник им не является, операции из
 * списка «требуют подтверждения» не проводятся сразу — создаётся заявка.
 */
export async function adjustStockItem(id: string, raw: unknown, warehouse?: string): Promise<ActionResult & { pending?: boolean }> {
  const staff = await requireModule("stock", "EDIT");
  const parsed = stockAdjustSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const { type, amount, comment, supplier } = parsed.data;
  const wh = await resolveWarehouse(warehouse);
  if (!wh) return { ok: false, error: "Склад не найден или выключен — обновите страницу" };

  if (needsStockApproval(await getStockPolicy(), staff.id, type)) {
    return createStockRequest(staff, wh.id, id, type, amount, comment || null, supplier || null);
  }

  const result = await adjustStock(wh.id, id, type, amount, comment || null, staff.name, supplier || null);
  if (result.ok) {
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, unit: true } });
    const left = await balanceOf(wh.id, id);
    await audit(staff, {
      section: "stock",
      action: "adjust",
      summary: `${opText(type, amount, item?.unit)} «${item?.name ?? "?"}»${item ? `, остаток ${qtyText(left, item.unit)}` : ""}${await whereText(wh.id)}${supplier ? `, поставщик ${supplier}` : ""}${comment ? ` — ${comment}` : ""}`,
      entityId: id,
    });
    done();
  }
  return result;
}

/**
 * Перемещение позиции на другой склад. Если списание у сотрудника идёт через
 * подтверждение ответственного, перемещение тоже проводит только ответственный.
 */
export async function transferStockItem(id: string, raw: { from: string; to: string; amount: unknown; comment?: string }): Promise<ActionResult> {
  const staff = await requireModule("stock", "EDIT");
  const amount = Number(String(raw.amount ?? "").replace(",", "."));
  if (!(amount > 0) || amount > 1_000_000) return { ok: false, error: "Укажите количество больше нуля", fieldErrors: { amount: "Больше нуля" } };
  if (needsStockApproval(await getStockPolicy(), staff.id, "WRITE_OFF")) {
    return { ok: false, error: "Перемещение между складами проводит ответственный за склад." };
  }
  const from = await resolveWarehouse(raw.from, { requireActive: false });
  const to = await resolveWarehouse(raw.to);
  if (!from || !to) return { ok: false, error: "Склад не найден или выключен" };
  const comment = String(raw.comment ?? "").trim().slice(0, 300) || null;
  const result = await transferStock(from.id, to.id, id, amount, comment, staff.name);
  if (!result.ok) return result;
  const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, unit: true } });
  await audit(staff, {
    section: "stock",
    action: "adjust",
    summary: `Перемещение: ${qtyText(amount, item?.unit)} «${item?.name ?? "?"}» — ${from.name} → ${to.name}${comment ? ` — ${comment}` : ""}`,
    entityId: id,
  });
  done();
  return { ok: true };
}

async function createStockRequest(
  staff: StaffUser,
  warehouseId: string,
  stockItemId: string,
  type: ManualStockOp,
  amount: number,
  comment: string | null,
  supplier: string | null
): Promise<ActionResult & { pending?: boolean }> {
  const item = await prisma.stockItem.findUnique({ where: { id: stockItemId }, select: { name: true, unit: true } });
  if (!item) return { ok: false, error: "Позиция не найдена" };
  if (type !== "INVENTORY" && !(amount > 0)) return { ok: false, error: "Количество должно быть больше нуля" };
  const now = await balanceOf(warehouseId, stockItemId);
  const request = await prisma.stockRequest.create({
    data: {
      stockItemId,
      warehouseId,
      type,
      amount,
      quantityAtRequest: now,
      comment,
      supplier: type === "RECEIPT" ? supplier : null,
      requestedById: staff.id,
      requestedByName: staff.name,
    },
  });
  const what = `${opText(type, amount, item.unit)} «${item.name}»${await whereText(warehouseId)} (сейчас ${qtyText(now, item.unit)})`;
  await audit(staff, { section: "stock", action: "request", summary: `Заявка на подтверждение: ${what}${comment ? ` — ${comment}` : ""}`, entityId: stockItemId });
  const policy = await getStockPolicy();
  const e = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  await notifyUsers(
    policy.responsibleIds,
    `Склад: заявка от ${staff.name}`,
    [`<b>📦 Заявка на подтверждение</b>`, e(what), comment ? `Комментарий: ${e(comment)}` : "", `От: ${e(staff.name)}`, "", `${getSiteUrl()}/admin/stock?tab=requests&wh=${warehouseId}`]
      .filter(Boolean)
      .join("\n")
  );
  done();
  return { ok: true, pending: true, id: request.id };
}

/** Ответственный за склад подтверждает заявку — операция проводится */
export async function approveStockRequest(id: string, note?: string): Promise<ActionResult> {
  const me = await requireStockResponsible();
  if (!me) return { ok: false, error: "Подтверждать заявки может только ответственный за склад." };
  const request = await prisma.stockRequest.findUnique({ where: { id }, include: { stockItem: { select: { name: true, unit: true } } } });
  if (!request) return { ok: false, error: "Заявка не найдена" };
  // Заявку могли уже обработать в другой вкладке — переводим статус только из «ожидает»
  const claimed = await prisma.stockRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "APPROVED", decidedByName: me.name, decidedAt: new Date(), decisionNote: note?.trim().slice(0, 300) || null },
  });
  if (claimed.count === 0) return { ok: false, error: "Заявка уже обработана — обновите страницу" };

  if (request.type === "UNIT_CHANGE") return approveUnitChange(request, me);

  const type = request.type as ManualStockOp;
  const amount = toNumber(request.amount);
  const comment = [request.comment, `заявка: ${request.requestedByName}, подтвердил: ${me.name}`].filter(Boolean).join(" · ");
  const result = await adjustStock(request.warehouseId, request.stockItemId, type, amount, comment, request.requestedByName, request.supplier);
  if (!result.ok) {
    await prisma.stockRequest.update({ where: { id }, data: { status: "PENDING", decidedByName: null, decidedAt: null, decisionNote: null } });
    return result;
  }
  const left = await balanceOf(request.warehouseId, request.stockItemId);
  await audit(me, {
    section: "stock",
    action: "approve",
    summary: `Подтверждена заявка ${request.requestedByName}: ${opText(type, amount, request.stockItem.unit)} «${request.stockItem.name}»${await whereText(request.warehouseId)}, остаток ${qtyText(left, request.stockItem.unit)}`,
    entityId: request.stockItemId,
  });
  if (request.requestedById) {
    await notifyUsers([request.requestedById], "Склад: заявка подтверждена", `✅ Заявка подтверждена (${me.name}): ${opText(type, amount, request.stockItem.unit)} «${request.stockItem.name}»`);
  }
  done();
  return { ok: true };
}

/** Ответственный отклоняет заявку (с причиной) */
export async function rejectStockRequest(id: string, reason: string): Promise<ActionResult> {
  const me = await requireStockResponsible();
  if (!me) return { ok: false, error: "Отклонять заявки может только ответственный за склад." };
  const note = reason.trim().slice(0, 300);
  if (note.length < 2) return { ok: false, error: "Укажите причину отказа", fieldErrors: { reason: "Укажите причину" } };
  const request = await prisma.stockRequest.findUnique({ where: { id }, include: { stockItem: { select: { name: true, unit: true } } } });
  if (!request) return { ok: false, error: "Заявка не найдена" };
  const claimed = await prisma.stockRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "REJECTED", decidedByName: me.name, decidedAt: new Date(), decisionNote: note },
  });
  if (claimed.count === 0) return { ok: false, error: "Заявка уже обработана — обновите страницу" };
  const what =
    request.type === "UNIT_CHANGE" && request.oldUnit && request.newUnit
      ? `${unitChangeText(request.oldUnit, request.newUnit, toNumber(request.unitFactor ?? 1))} «${request.stockItem.name}»`
      : `${opText(request.type as ManualStockOp, toNumber(request.amount), request.stockItem.unit)} «${request.stockItem.name}»`;
  await audit(me, { section: "stock", action: "reject", summary: `Отклонена заявка ${request.requestedByName}: ${what} — ${note}`, entityId: request.stockItemId });
  if (request.requestedById) {
    await notifyUsers([request.requestedById], "Склад: заявка отклонена", `❌ Заявка отклонена (${me.name}): ${what}\nПричина: ${note}`);
  }
  done();
  return { ok: true };
}

/** Автор отзывает свою заявку, пока её не рассмотрели */
export async function cancelStockRequest(id: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const claimed = await prisma.stockRequest.updateMany({
    where: { id, status: "PENDING", requestedById: me.id },
    data: { status: "REJECTED", decidedByName: me.name, decidedAt: new Date(), decisionNote: "Отозвана автором" },
  });
  if (claimed.count === 0) return { ok: false, error: "Заявка уже обработана или не ваша" };
  await audit(me, { section: "stock", action: "request", summary: "Заявка на складскую операцию отозвана автором" });
  done();
  return { ok: true };
}

/** Какие операции требуют подтверждения — меняет только администратор */
export async function saveStockApprovalTypes(types: string[]): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  if (!isSuperAdmin(me.role)) return { ok: false, error: "Правила подтверждения меняет только администратор." };
  const value = parseApprovalTypes(types);
  await prisma.settings.upsert({ where: { id: "main" }, create: { id: "main", stockApprovalTypes: value }, update: { stockApprovalTypes: value } });
  await audit(me, {
    section: "stock",
    action: "update",
    summary: `Подтверждение ответственного требуется для: ${value.length ? value.map((t) => OP_TITLES[t].toLowerCase()).join(", ") : "ничего"}`,
  });
  done();
  return { ok: true };
}

/** Ответственный за склад — текущий сотрудник (или null) */
async function requireStockResponsible(): Promise<StaffUser | null> {
  const me = await requireModule("stock", "EDIT");
  const policy = await getStockPolicy();
  return policy.responsibleIds.includes(me.id) ? me : null;
}

/** Рецепт товара для варианта (или для всех вариантов) — администратор */
export async function saveRecipe(productId: string, raw: unknown): Promise<ActionResult> {
  const me = await requireAnyModule(["products", "stock"], "EDIT");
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
  const me = await requireModule("stock", "EDIT");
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

/** «Единица: кг → г (×1000)» */
function unitChangeText(from: StockUnitCode, to: StockUnitCode, factor: number) {
  const mult = factor === 1 ? "числа без изменений" : `количества ×${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 6 }).format(factor)}`;
  return `Единица: ${UNIT_LABELS[from]} → ${UNIT_LABELS[to]} (${mult})`;
}

/**
 * Смена единицы измерения позиции (ошибка при создании: штуки вместо килограммов и т. п.).
 * Позиция без истории (нет движений, рецептов и остатков) — меняется сразу. С историей:
 * если назначен ответственный за склад, остальные сотрудники отправляют заявку, а
 * ответственный подтверждает; без ответственного — сразу, как и остальные операции.
 */
export async function changeStockUnit(id: string, raw: unknown): Promise<ActionResult & { pending?: boolean }> {
  const staff = await requireModule("stock", "EDIT");
  const parsed = stockUnitChangeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const { unit, factor, comment } = parsed.data;
  const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, unit: true } });
  if (!item) return { ok: false, error: "Позиция не найдена" };
  if (item.unit === unit) return { ok: false, error: "У позиции уже эта единица", fieldErrors: { unit: "Выберите другую единицу" } };
  const text = unitChangeText(item.unit, unit, factor);

  const [moves, recipes, balances] = await Promise.all([
    prisma.stockMovement.count({ where: { stockItemId: id } }),
    prisma.recipeLine.count({ where: { stockItemId: id } }),
    prisma.warehouseStock.count({ where: { stockItemId: id, quantity: { not: 0 } } }),
  ]);
  const hasHistory = moves + recipes + balances > 0;
  const policy = await getStockPolicy();
  if (hasHistory && policy.responsibleIds.length > 0 && !policy.responsibleIds.includes(staff.id)) {
    const duplicate = await prisma.stockRequest.count({ where: { stockItemId: id, type: "UNIT_CHANGE", status: "PENDING" } });
    if (duplicate) return { ok: false, error: "Заявка на смену единицы уже ждёт подтверждения" };
    await prisma.stockRequest.create({
      data: {
        stockItemId: id,
        warehouseId: await defaultWarehouseId(),
        type: "UNIT_CHANGE",
        amount: 0,
        quantityAtRequest: 0,
        oldUnit: item.unit,
        newUnit: unit,
        unitFactor: factor,
        comment,
        requestedById: staff.id,
        requestedByName: staff.name,
      },
    });
    await audit(staff, { section: "stock", action: "request", summary: `Заявка на подтверждение: ${text} «${item.name}» — ${comment}`, entityId: id });
    const e = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    await notifyUsers(
      policy.responsibleIds,
      `Склад: заявка от ${staff.name}`,
      [`<b>📦 Заявка на подтверждение</b>`, e(`${text} «${item.name}»`), `Причина: ${e(comment)}`, `От: ${e(staff.name)}`, "", `${getSiteUrl()}/admin/stock?tab=requests`].join("\n")
    );
    done();
    return { ok: true, pending: true };
  }

  const result = await changeStockItemUnit(id, unit, factor, `${text} — ${comment}`, staff.name);
  if (!result.ok) return result;
  await audit(staff, { section: "stock", action: "update", summary: `${text} «${item.name}» — ${comment}`, entityId: id });
  done();
  return { ok: true };
}

/** Подтверждение заявки на смену единицы */
async function approveUnitChange(
  request: { id: string; stockItemId: string; oldUnit: StockUnitCode | null; newUnit: StockUnitCode | null; unitFactor: unknown; comment: string | null; requestedById: string | null; requestedByName: string; stockItem: { name: string; unit: StockUnitCode } },
  me: StaffUser
): Promise<ActionResult> {
  const rollback = () => prisma.stockRequest.update({ where: { id: request.id }, data: { status: "PENDING", decidedByName: null, decidedAt: null, decisionNote: null } });
  if (!request.newUnit || !request.oldUnit) {
    await rollback();
    return { ok: false, error: "Заявка повреждена — отклоните её" };
  }
  // Единицу уже поменяли другим способом — подтверждать нечего
  if (request.stockItem.unit !== request.oldUnit) {
    await rollback();
    return { ok: false, error: "Единица позиции уже изменилась — отклоните заявку" };
  }
  const factor = toNumber(request.unitFactor ?? 1);
  const text = unitChangeText(request.oldUnit, request.newUnit, factor);
  const comment = [text, request.comment, `заявка: ${request.requestedByName}, подтвердил: ${me.name}`].filter(Boolean).join(" · ");
  const result = await changeStockItemUnit(request.stockItemId, request.newUnit, factor, comment, request.requestedByName);
  if (!result.ok) {
    await rollback();
    return result;
  }
  await audit(me, { section: "stock", action: "approve", summary: `Подтверждена заявка ${request.requestedByName}: ${text} «${request.stockItem.name}»`, entityId: request.stockItemId });
  if (request.requestedById) {
    await notifyUsers([request.requestedById], "Склад: заявка подтверждена", `✅ Заявка подтверждена (${me.name}): ${text} «${request.stockItem.name}»`);
  }
  done();
  return { ok: true };
}

/** Добавить позицию в выборку склада (позиция появляется в его остатках с нулём) */
export async function addItemToWarehouse(id: string, warehouse: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const wh = await resolveWarehouse(warehouse);
  if (!wh) return { ok: false, error: "Склад не найден или выключен — обновите страницу" };
  const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true } });
  if (!item) return { ok: false, error: "Позиция не найдена" };
  await prisma.warehouseStock.upsert({
    where: { warehouseId_stockItemId: { warehouseId: wh.id, stockItemId: id } },
    create: { warehouseId: wh.id, stockItemId: id },
    update: {},
  });
  await audit(me, { section: "stock", action: "update", summary: `Позиция «${item.name}» добавлена на склад «${wh.name}»`, entityId: id });
  done();
  return { ok: true };
}

/**
 * Убрать позицию из выборки склада. Только с нулевым остатком, без ожидающих
 * заявок и если позиция есть ещё на каком-то складе (иначе её не будет видно нигде).
 */
export async function removeItemFromWarehouse(id: string, warehouse: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const wh = await resolveWarehouse(warehouse, { requireActive: false });
  if (!wh) return { ok: false, error: "Склад не найден — обновите страницу" };
  const [item, rows, pending] = await Promise.all([
    prisma.stockItem.findUnique({ where: { id }, select: { name: true } }),
    prisma.warehouseStock.findMany({ where: { stockItemId: id }, select: { warehouseId: true, quantity: true } }),
    prisma.stockRequest.count({ where: { stockItemId: id, warehouseId: wh.id, status: "PENDING" } }),
  ]);
  if (!item) return { ok: false, error: "Позиция не найдена" };
  const here = rows.find((r) => r.warehouseId === wh.id);
  if (!here) return { ok: true };
  if (toNumber(here.quantity) !== 0) return { ok: false, error: "На складе есть остаток — сначала спишите его или переместите на другой склад." };
  if (pending > 0) return { ok: false, error: "По позиции на этом складе есть заявка — сначала рассмотрите её." };
  if (rows.length < 2) return { ok: false, error: "Позиция есть только на этом складе. Чтобы убрать её совсем — выключите «Используется»." };
  await prisma.warehouseStock.delete({ where: { warehouseId_stockItemId: { warehouseId: wh.id, stockItemId: id } } });
  await audit(me, { section: "stock", action: "update", summary: `Позиция «${item.name}» убрана со склада «${wh.name}»`, entityId: id });
  done();
  return { ok: true };
}
