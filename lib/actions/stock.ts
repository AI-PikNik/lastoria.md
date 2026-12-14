"use server";

import { audit, auditName } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAnyModule, requireModule } from "@/lib/auth-guard";
import { adjustStock, checkLowStock } from "@/lib/stock";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import { needsStockApproval, normalizeStockName, parseApprovalTypes, UNIT_LABELS, type ManualStockOp } from "@/lib/stock-calc";
import { getStockPolicy } from "@/lib/stock-approval";
import { notifyUsers } from "@/lib/notifications";
import { getSiteUrl } from "@/lib/site-url";
import { isSuperAdmin } from "@/lib/roles";
import type { StaffUser } from "@/lib/auth-guard";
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
  const me = await requireModule("stock", "EDIT");
  const parsed = stockItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  // Дубли запрещены: «Моцарелла» и «моцарелла » — одна позиция
  const others = await prisma.stockItem.findMany({ where: id ? { NOT: { id } } : {}, select: { name: true } });
  if (others.some((o) => normalizeStockName(o.name) === normalizeStockName(d.name))) {
    return { ok: false, error: "Такая позиция уже есть на складе", fieldErrors: { name: "Такая позиция уже есть — сделайте по ней приход" } };
  }
  const data = {
    name: d.name,
    section: d.section || null,
    unit: d.unit,
    minQuantity: d.minQuantity,
    isActive: d.isActive,
    note: d.note || null,
    externalCode: d.externalCode || null,
  };
  if (id) {
    await prisma.stockItem.update({ where: { id }, data });
    await checkLowStock([id]);
  } else {
    const item = await prisma.stockItem.create({ data });
    if (d.initialQuantity) {
      // Начальный остаток — это инвентаризация: у неответственного сотрудника он уходит на подтверждение
      if (needsStockApproval(await getStockPolicy(), me.id, "INVENTORY")) {
        await createStockRequest(me, item.id, "INVENTORY", d.initialQuantity, "Начальный остаток", null);
      } else {
        await adjustStock(item.id, "INVENTORY", d.initialQuantity, "Начальный остаток", me.name);
      }
    }
  }
  await audit(me, { section: "stock", action: id ? "update" : "create", summary: `${id ? "Изменена" : "Добавлена"} позиция склада «${d.name}»${!id && d.initialQuantity ? `, остаток ${d.initialQuantity}` : ""}${d.minQuantity != null ? `, минимум ${d.minQuantity}` : ""}`, entityId: id });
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
export async function adjustStockItem(id: string, raw: unknown): Promise<ActionResult & { pending?: boolean }> {
  const staff = await requireModule("stock", "EDIT");
  const parsed = stockAdjustSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const { type, amount, comment, supplier } = parsed.data;

  if (needsStockApproval(await getStockPolicy(), staff.id, type)) {
    return createStockRequest(staff, id, type, amount, comment || null, supplier || null);
  }

  const result = await adjustStock(id, type, amount, comment || null, staff.name, supplier || null);
  if (result.ok) {
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, unit: true, quantity: true } });
    await audit(staff, {
      section: "stock",
      action: "adjust",
      summary: `${opText(type, amount, item?.unit)} «${item?.name ?? "?"}»${item ? `, остаток ${qtyText(toNumber(item.quantity), item.unit)}` : ""}${supplier ? `, поставщик ${supplier}` : ""}${comment ? ` — ${comment}` : ""}`,
      entityId: id,
    });
    done();
  }
  return result;
}

async function createStockRequest(
  staff: StaffUser,
  stockItemId: string,
  type: ManualStockOp,
  amount: number,
  comment: string | null,
  supplier: string | null
): Promise<ActionResult & { pending?: boolean }> {
  const item = await prisma.stockItem.findUnique({ where: { id: stockItemId }, select: { name: true, unit: true, quantity: true } });
  if (!item) return { ok: false, error: "Позиция не найдена" };
  if (type !== "INVENTORY" && !(amount > 0)) return { ok: false, error: "Количество должно быть больше нуля" };
  const request = await prisma.stockRequest.create({
    data: {
      stockItemId,
      type,
      amount,
      quantityAtRequest: item.quantity,
      comment,
      supplier: type === "RECEIPT" ? supplier : null,
      requestedById: staff.id,
      requestedByName: staff.name,
    },
  });
  const what = `${opText(type, amount, item.unit)} «${item.name}» (сейчас ${qtyText(toNumber(item.quantity), item.unit)})`;
  await audit(staff, { section: "stock", action: "request", summary: `Заявка на подтверждение: ${what}${comment ? ` — ${comment}` : ""}`, entityId: stockItemId });
  const policy = await getStockPolicy();
  const e = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  await notifyUsers(
    policy.responsibleIds,
    `Склад: заявка от ${staff.name}`,
    [`<b>📦 Заявка на подтверждение</b>`, e(what), comment ? `Комментарий: ${e(comment)}` : "", `От: ${e(staff.name)}`, "", `${getSiteUrl()}/admin/stock?tab=requests`]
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

  const type = request.type as ManualStockOp;
  const amount = toNumber(request.amount);
  const comment = [request.comment, `заявка: ${request.requestedByName}, подтвердил: ${me.name}`].filter(Boolean).join(" · ");
  const result = await adjustStock(request.stockItemId, type, amount, comment, request.requestedByName, request.supplier);
  if (!result.ok) {
    await prisma.stockRequest.update({ where: { id }, data: { status: "PENDING", decidedByName: null, decidedAt: null, decisionNote: null } });
    return result;
  }
  const item = await prisma.stockItem.findUnique({ where: { id: request.stockItemId }, select: { quantity: true } });
  await audit(me, {
    section: "stock",
    action: "approve",
    summary: `Подтверждена заявка ${request.requestedByName}: ${opText(type, amount, request.stockItem.unit)} «${request.stockItem.name}»${item ? `, остаток ${qtyText(toNumber(item.quantity), request.stockItem.unit)}` : ""}`,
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
  const what = `${opText(request.type as ManualStockOp, toNumber(request.amount), request.stockItem.unit)} «${request.stockItem.name}»`;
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
