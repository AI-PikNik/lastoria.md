"use server";

import { audit, auditName } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { promoSchema } from "@/lib/validation";
import type { Prisma } from "@/lib/generated/prisma/client";
import { revalidatePublicSite } from "@/lib/admin-data";
import { showcaseBlockReason } from "@/lib/promo-showcase-calc";

export interface ActionResult {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

function flatten(error: import("zod").ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0]?.toString() ?? "form";
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

function safeJsonArray(value: FormDataEntryValue | null): unknown[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeJsonObject(value: FormDataEntryValue | null): Record<string, unknown> {
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function parsePromoForm(formData: FormData) {
  return promoSchema.safeParse({
    name: formData.get("name"),
    publicNames: safeJsonObject(formData.get("publicNames")),
    code: String(formData.get("code") || "").toUpperCase(),
    type: formData.get("type"),
    value: formData.get("value"),
    scope: formData.get("scope"),
    targetIds: safeJsonArray(formData.get("targetIds")),
    bundleQty: formData.get("type") === "BUNDLE" && formData.get("bundleMode") === "any" ? formData.get("bundleQty") || null : null,
    minOrderAmount: formData.get("minOrderAmount") || null,
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt"),
    isActive: formData.get("isActive") === "on",
    stackable: formData.get("stackable") === "on",
    channel: formData.get("channel") || "ALL",
    staffRoles: formData.getAll("staffRoles").map(String),
    maxUses: formData.get("maxUses") || null,
    onePerPhone: formData.get("onePerPhone") === "on",
    linkOnly: formData.get("linkOnly") === "on",
    showOnSite: formData.get("showOnSite") === "on",
    descriptions: safeJsonObject(formData.get("descriptions")),
    imageUrl: formData.get("imageUrl") || null,
  });
}

export async function createPromo(formData: FormData): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  const parsed = parsePromoForm(formData);
  if (!parsed.success) {
    return { ok: false, error: "Проверьте поля формы", fieldErrors: flatten(parsed.error) };
  }

  if (parsed.data.code) {
    const existing = await prisma.promo.findUnique({ where: { code: parsed.data.code } });
    if (existing) return { ok: false, fieldErrors: { code: "Такой промокод уже используется" } };
  }

  await prisma.promo.create({
    data: {
      ...parsed.data,
      code: parsed.data.code || null,
      minOrderAmount: parsed.data.minOrderAmount ?? null,
      maxUses: parsed.data.maxUses ?? null,
      targetIds: parsed.data.targetIds as unknown as Prisma.InputJsonValue,
      publicNames: parsed.data.publicNames as unknown as Prisma.InputJsonValue,
      descriptions: parsed.data.descriptions as unknown as Prisma.InputJsonValue,
      imageUrl: parsed.data.imageUrl ?? null,
      staffRoles: parsed.data.staffRoles as unknown as Prisma.InputJsonValue,
    },
  });

  await audit(me, { section: "promos", action: "create", summary: `Создано промо «${parsed.data.name}»${parsed.data.code ? ` (код ${parsed.data.code})` : ""}` });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

export async function updatePromo(id: string, formData: FormData): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  const parsed = parsePromoForm(formData);
  if (!parsed.success) {
    return { ok: false, error: "Проверьте поля формы", fieldErrors: flatten(parsed.error) };
  }

  if (parsed.data.code) {
    const existing = await prisma.promo.findFirst({
      where: { code: parsed.data.code, NOT: { id } },
    });
    if (existing) return { ok: false, fieldErrors: { code: "Такой промокод уже используется" } };
  }

  await prisma.promo.update({
    where: { id },
    data: {
      ...parsed.data,
      code: parsed.data.code || null,
      minOrderAmount: parsed.data.minOrderAmount ?? null,
      maxUses: parsed.data.maxUses ?? null,
      targetIds: parsed.data.targetIds as unknown as Prisma.InputJsonValue,
      publicNames: parsed.data.publicNames as unknown as Prisma.InputJsonValue,
      descriptions: parsed.data.descriptions as unknown as Prisma.InputJsonValue,
      imageUrl: parsed.data.imageUrl ?? null,
      staffRoles: parsed.data.staffRoles as unknown as Prisma.InputJsonValue,
    },
  });

  await audit(me, { section: "promos", action: "update", summary: `Изменено промо «${parsed.data.name}»`, entityId: id });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

export async function togglePromoActive(id: string, isActive: boolean): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  await prisma.promo.update({ where: { id }, data: { isActive } });
  await audit(me, { section: "promos", action: "update", summary: `Промо ${await auditName.promo(id)} ${isActive ? "включено" : "выключено"}`, entityId: id });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

/** Показ в разделе «Акции» на сайте (на работу скидки не влияет) */
export async function togglePromoShowcase(id: string, showOnSite: boolean): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  const promo = await prisma.promo.findUnique({ where: { id }, select: { channel: true, linkOnly: true } });
  if (!promo) return { ok: false, error: "Промо не найдено" };
  const blocked = showOnSite ? showcaseBlockReason(promo) : null;
  if (blocked) return { ok: false, error: blocked };
  await prisma.promo.update({ where: { id }, data: { showOnSite } });
  await audit(me, {
    section: "promos",
    action: "update",
    summary: `Промо ${await auditName.promo(id)}: ${showOnSite ? "показано" : "скрыто"} в разделе «Акции» на сайте`,
    entityId: id,
  });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

export async function deletePromo(id: string): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  await audit(me, { section: "promos", action: "delete", summary: `Удалено промо ${await auditName.promo(id)}`, entityId: id });
  await prisma.promo.delete({ where: { id } });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

/** Порядок действующих акций в разделе «Акции»: ids — сверху вниз */
export async function reorderShowcase(ids: string[]): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  const list = ids.filter((id) => typeof id === "string").slice(0, 200);
  await prisma.$transaction(list.map((id, index) => prisma.promo.updateMany({ where: { id }, data: { showcaseOrder: index } })));
  await audit(me, { section: "promos", action: "update", summary: "Изменён порядок акций в разделе «Акции» на сайте" });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}

/** Закрепить акцию наверху раздела «Акции» (действует, пока акция не завершилась) */
export async function setShowcasePinned(id: string, pinned: boolean): Promise<ActionResult> {
  const me = await requireModule("promos", "EDIT");
  const promo = await prisma.promo.findUnique({ where: { id }, select: { id: true } });
  if (!promo) return { ok: false, error: "Промо не найдено" };
  await prisma.promo.update({ where: { id }, data: { showcasePinned: pinned } });
  await audit(me, {
    section: "promos",
    action: "update",
    summary: `Промо ${await auditName.promo(id)}: ${pinned ? "закреплено наверху" : "откреплено"} в разделе «Акции»`,
    entityId: id,
  });
  revalidatePath("/admin/promos");
  revalidatePublicSite();
  return { ok: true };
}
