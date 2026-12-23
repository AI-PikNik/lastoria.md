"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { refreshStockVisibility } from "@/lib/stock-visibility";
import type { ActionResult } from "@/lib/action-result";

function done() {
  revalidatePath("/admin/stock");
  revalidatePath("/admin/locations");
}

function cleanName(raw: unknown): string {
  return String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
}

/** Создать или переименовать склад, включить / выключить */
export async function saveWarehouse(id: string | null, raw: { name: unknown; isActive?: boolean }): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const name = cleanName(raw.name);
  if (name.length < 2) return { ok: false, error: "Название склада — минимум 2 символа", fieldErrors: { name: "Минимум 2 символа" } };
  const same = await prisma.warehouse.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (same) return { ok: false, error: "Склад с таким названием уже есть", fieldErrors: { name: "Уже есть" } };
  if (id) {
    const current = await prisma.warehouse.findUnique({ where: { id } });
    if (!current) return { ok: false, error: "Склад не найден" };
    const isActive = raw.isActive ?? current.isActive;
    if (!isActive && current.isDefault) return { ok: false, error: "Основной склад нельзя выключить — сначала сделайте основным другой." };
    await prisma.warehouse.update({ where: { id }, data: { name, isActive } });
    await audit(me, { section: "stock", action: "update", summary: `Склад «${current.name}»${current.name !== name ? ` переименован в «${name}»` : ""}${isActive !== current.isActive ? (isActive ? ", включён" : ", выключен") : ""}` });
  } else {
    const count = await prisma.warehouse.count();
    await prisma.warehouse.create({ data: { name, sortOrder: count, isDefault: count === 0 } });
    await audit(me, { section: "stock", action: "create", summary: `Добавлен склад «${name}»` });
  }
  await refreshStockVisibility();
  done();
  return { ok: true };
}

/** Основной склад: на него — заказы без заведения и заведения без склада */
export async function setDefaultWarehouse(id: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const target = await prisma.warehouse.findUnique({ where: { id } });
  if (!target) return { ok: false, error: "Склад не найден" };
  if (!target.isActive) return { ok: false, error: "Сначала включите склад" };
  await prisma.$transaction([
    prisma.warehouse.updateMany({ where: { isDefault: true }, data: { isDefault: false } }),
    prisma.warehouse.update({ where: { id }, data: { isDefault: true } }),
  ]);
  await audit(me, { section: "stock", action: "update", summary: `Основной склад — «${target.name}»` });
  await refreshStockVisibility();
  done();
  return { ok: true };
}

/** Удалить можно только пустой склад без истории и без заведений */
export async function deleteWarehouse(id: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const target = await prisma.warehouse.findUnique({
    where: { id },
    include: { _count: { select: { movements: true, locations: true, requests: true } } },
  });
  if (!target) return { ok: true };
  if (target.isDefault) return { ok: false, error: "Основной склад удалить нельзя." };
  if (target._count.movements > 0 || target._count.requests > 0) return { ok: false, error: "У склада есть история движений — его можно только выключить." };
  if (target._count.locations > 0) return { ok: false, error: "К складу привязаны заведения — сначала привяжите их к другому складу." };
  await prisma.warehouse.delete({ where: { id } });
  await audit(me, { section: "stock", action: "delete", summary: `Удалён склад «${target.name}»` });
  done();
  return { ok: true };
}

/** С какого склада заведение берёт ингредиенты */
export async function setLocationWarehouse(locationId: string, warehouseId: string): Promise<ActionResult> {
  const me = await requireModule("stock", "EDIT");
  const [location, warehouse] = await Promise.all([
    prisma.location.findUnique({ where: { id: locationId }, select: { name: true } }),
    prisma.warehouse.findUnique({ where: { id: warehouseId }, select: { name: true, isActive: true } }),
  ]);
  if (!location || !warehouse) return { ok: false, error: "Заведение или склад не найдены" };
  if (!warehouse.isActive) return { ok: false, error: "Склад выключен" };
  await prisma.location.update({ where: { id: locationId }, data: { warehouseId } });
  const name = (location.name as Record<string, string>)?.ru || (location.name as Record<string, string>)?.ro || "заведение";
  await audit(me, { section: "stock", action: "update", summary: `Заведение «${name}» берёт со склада «${warehouse.name}»` });
  await refreshStockVisibility();
  done();
  return { ok: true };
}
