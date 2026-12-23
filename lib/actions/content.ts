"use server";

import { audit } from "@/lib/audit";
import { defaultWarehouseId } from "@/lib/warehouses";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { faqItemSchema, flattenZodError, locationImageSchema, locationSchema } from "@/lib/validation";
import { revalidatePublicSite } from "@/lib/admin-data";
import type { ActionResult } from "@/lib/action-result";
import type { Prisma } from "@/lib/generated/prisma/client";

const json = (value: unknown) => value as Prisma.InputJsonValue;

function done(path: string): ActionResult {
  revalidatePath(path);
  revalidatePublicSite();
  return { ok: true };
}

/* ── Вопросы-ответы (FAQ) ── */

export async function saveFaqItem(id: string | null, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("faq", "EDIT");
  const parsed = faqItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const data = { question: json(parsed.data.question), answer: json(parsed.data.answer), isActive: parsed.data.isActive };
  if (id) {
    await prisma.faqItem.update({ where: { id }, data });
  } else {
    const last = await prisma.faqItem.aggregate({ _max: { sortOrder: true } });
    await prisma.faqItem.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  }
  await audit(me, { section: "content", action: id ? "update" : "create", summary: `${id ? "Изменён" : "Добавлен"} вопрос FAQ «${(parsed.data.question.ru || parsed.data.question.ro || "")}»`, entityId: id });
  return done("/admin/faq");
}

export async function setFaqItemActive(id: string, isActive: boolean): Promise<ActionResult> {
  const me = await requireModule("faq", "EDIT");
  await prisma.faqItem.update({ where: { id }, data: { isActive } });
  await audit(me, { section: "content", action: "update", summary: `Вопрос FAQ ${isActive ? "показан" : "скрыт"}`, entityId: id });
  return done("/admin/faq");
}

export async function deleteFaqItem(id: string): Promise<ActionResult> {
  const me = await requireModule("faq", "EDIT");
  await prisma.faqItem.delete({ where: { id } });
  await audit(me, { section: "content", action: "delete", summary: "Удалён вопрос FAQ", entityId: id });
  return done("/admin/faq");
}

export async function reorderFaqItems(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("faq", "EDIT");
  await prisma.$transaction(ids.map((id, i) => prisma.faqItem.update({ where: { id }, data: { sortOrder: i + 1 } })));
  await audit(me, { section: "content", action: "reorder", summary: "Изменён порядок вопросов FAQ" });
  return done("/admin/faq");
}

/* ── Заведения (страница «О нас») ── */

export async function saveLocation(id: string | null, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  const parsed = locationSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  const data = {
    name: json(d.name),
    description: json(d.description),
    hours: json(d.hours),
    address: d.address,
    phone: d.phone,
    mapUrl: d.mapUrl,
    isActive: d.isActive,
    pickupEnabled: d.pickupEnabled,
  };
  let savedId = id;
  if (id) {
    await prisma.location.update({ where: { id }, data });
  } else {
    const last = await prisma.location.aggregate({ _max: { sortOrder: true } });
    // Новое заведение берёт с основного склада — поменять можно в «Склад → Склады»
    savedId = (await prisma.location.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1, warehouseId: await defaultWarehouseId() } })).id;
  }
  await audit(me, { section: "content", action: id ? "update" : "create", summary: `${id ? "Изменено" : "Добавлено"} заведение «${(parsed.data.name.ru || parsed.data.name.ro || "")}»`, entityId: savedId });
  return { ...done("/admin/locations"), id: savedId ?? undefined };
}

export async function setLocationActive(id: string, isActive: boolean): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  await prisma.location.update({ where: { id }, data: { isActive } });
  await audit(me, { section: "content", action: "update", summary: `Заведение ${isActive ? "показано" : "скрыто"} на странице «О нас»`, entityId: id });
  return done("/admin/locations");
}

export async function deleteLocation(id: string): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  await prisma.location.delete({ where: { id } });
  await audit(me, { section: "content", action: "delete", summary: "Удалено заведение", entityId: id });
  return done("/admin/locations");
}

export async function reorderLocations(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  await prisma.$transaction(ids.map((id, i) => prisma.location.update({ where: { id }, data: { sortOrder: i + 1 } })));
  await audit(me, { section: "content", action: "reorder", summary: "Изменён порядок заведений" });
  return done("/admin/locations");
}

/* ── Галерея заведения ── */

export async function addLocationImages(locationId: string, urls: string[]): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  const clean = urls.map((u) => u.trim()).filter(Boolean).slice(0, 50);
  if (clean.length === 0) return { ok: false, error: "Нет фото для добавления" };
  const last = await prisma.locationImage.aggregate({ where: { locationId }, _max: { sortOrder: true } });
  const start = last._max.sortOrder ?? 0;
  await prisma.locationImage.createMany({
    data: clean.map((url, i) => ({ locationId, url, sortOrder: start + i + 1 })),
  });
  await audit(me, { section: "content", action: "upload", summary: `Добавлено фото в галерею заведения: ${clean.length}`, entityId: locationId });
  return done("/admin/locations");
}

export async function updateLocationImage(id: string, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  const parsed = locationImageSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  await prisma.locationImage.update({ where: { id }, data: { url: parsed.data.url, caption: json(parsed.data.caption) } });
  await audit(me, { section: "content", action: "update", summary: "Изменена подпись фото заведения", entityId: id });
  return done("/admin/locations");
}

export async function deleteLocationImage(id: string): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  await prisma.locationImage.delete({ where: { id } });
  await audit(me, { section: "content", action: "delete", summary: "Удалено фото из галереи заведения", entityId: id });
  return done("/admin/locations");
}

export async function reorderLocationImages(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("locations", "EDIT");
  await prisma.$transaction(ids.map((id, i) => prisma.locationImage.update({ where: { id }, data: { sortOrder: i + 1 } })));
  await audit(me, { section: "content", action: "reorder", summary: "Изменён порядок фото заведения" });
  return done("/admin/locations");
}
