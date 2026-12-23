"use server";

import { audit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { deliveryCitySchema, deliveryZoneSchema, flattenZodError } from "@/lib/validation";
import { revalidatePublicSite } from "@/lib/admin-data";
import type { ActionResult } from "@/lib/action-result";
import type { Prisma } from "@/lib/generated/prisma/client";

const json = (value: unknown) => value as Prisma.InputJsonValue;

function done(): ActionResult {
  revalidatePath("/admin/delivery");
  revalidatePublicSite();
  return { ok: true };
}

/* ── Города ── */

export async function saveCity(id: string | null, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  const parsed = deliveryCitySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const clash = await prisma.deliveryCity.findFirst({ where: { slug: parsed.data.slug, ...(id ? { NOT: { id } } : {}) } });
  if (clash) return { ok: false, fieldErrors: { slug: "Такой код города уже есть" } };

  const data = { slug: parsed.data.slug, names: json(parsed.data.names), isActive: parsed.data.isActive };
  if (id) {
    await prisma.deliveryCity.update({ where: { id }, data });
  } else {
    const last = await prisma.deliveryCity.aggregate({ _max: { sortOrder: true } });
    await prisma.deliveryCity.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  }
  await audit(me, { section: "delivery", action: id ? "update" : "create", summary: `${id ? "Изменён" : "Добавлен"} город доставки «${(parsed.data.names.ru || parsed.data.names.ro || parsed.data.names.en || "")}»` });
  return done();
}

export async function deleteCity(id: string): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  const zones = await prisma.deliveryZone.count({ where: { cityId: id } });
  if (zones > 0) return { ok: false, error: "Сначала удалите или перенесите районы этого города (или просто скройте город)." };
  await audit(me, { section: "delivery", action: "delete", summary: "Удалён город доставки", entityId: id });
  await prisma.deliveryCity.delete({ where: { id } });
  return done();
}

export async function reorderCities(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  await prisma.$transaction(ids.map((id, i) => prisma.deliveryCity.update({ where: { id }, data: { sortOrder: i + 1 } })));
  await audit(me, { section: "delivery", action: "reorder", summary: "Изменён порядок городов доставки" });
  return done();
}

/* ── Районы ── */

export async function saveZone(id: string | null, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  const parsed = deliveryZoneSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const data = {
    cityId: parsed.data.cityId,
    names: json(parsed.data.names),
    fee: parsed.data.fee,
    freeFrom: parsed.data.freeFrom ?? null,
    isActive: parsed.data.isActive,
    ...(parsed.data.locationId !== undefined ? { locationId: parsed.data.locationId || null } : {}),
  };
  if (data.locationId && !(await prisma.location.findUnique({ where: { id: data.locationId }, select: { id: true } }))) {
    return { ok: false, error: "Заведение не найдено — обновите страницу" };
  }
  if (id) {
    await prisma.deliveryZone.update({ where: { id }, data });
  } else {
    const last = await prisma.deliveryZone.aggregate({ where: { cityId: data.cityId }, _max: { sortOrder: true } });
    await prisma.deliveryZone.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  }
  await audit(me, { section: "delivery", action: id ? "update" : "create", summary: `${id ? "Изменён" : "Добавлен"} район «${(parsed.data.names.ru || parsed.data.names.ro || parsed.data.names.en || "")}»: ${parsed.data.fee} MDL${parsed.data.freeFrom ? `, бесплатно от ${parsed.data.freeFrom}` : ""}${parsed.data.isActive ? "" : " (скрыт)"}` });
  return done();
}

/** Район удаляется из списка; в старых заказах название района сохранено отдельно */
export async function deleteZone(id: string): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  await prisma.$transaction([
    prisma.order.updateMany({ where: { deliveryZoneId: id }, data: { deliveryZoneId: null } }),
    prisma.deliveryZone.delete({ where: { id } }),
  ]);
  await audit(me, { section: "delivery", action: "delete", summary: "Удалён район доставки", entityId: id });
  return done();
}

export async function reorderZones(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("delivery", "EDIT");
  await prisma.$transaction(ids.map((id, i) => prisma.deliveryZone.update({ where: { id }, data: { sortOrder: i + 1 } })));
  await audit(me, { section: "delivery", action: "reorder", summary: "Изменён порядок районов доставки" });
  return done();
}
