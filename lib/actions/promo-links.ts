"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { flattenZodError, promoLinkSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";
import { LINK_SLUG_RE } from "@/lib/promo-link";
import { formerSlugAuditWhere, missHistory } from "@/lib/link-misses";
import { daysAgo } from "@/lib/promo-links-data";

function parseLinkForm(formData: FormData) {
  return promoLinkSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    target: formData.get("target") || "MENU",
    targetId: formData.get("targetId") || "",
    locale: formData.get("locale") || "",
    promoId: formData.get("promoId") || "",
    utmSource: formData.get("utmSource") || "",
    utmMedium: formData.get("utmMedium") || "",
    utmCampaign: formData.get("utmCampaign") || "",
    isActive: formData.get("isActive") === "on",
  });
}

/** Привязать можно только акцию с промокодом, которая действует на сайте */
async function checkPromo(promoId: string | null): Promise<string | null> {
  if (!promoId) return null;
  const promo = await prisma.promo.findUnique({ where: { id: promoId }, select: { code: true, channel: true } });
  if (!promo) return "Акция не найдена";
  if (!promo.code) return "У акции нет промокода — она и так применяется всем автоматически";
  if (promo.channel === "STAFF") return "Акция «только админка» на сайте не действует";
  return null;
}

function done(id?: string) {
  revalidatePath("/admin/links");
  if (id) revalidatePath(`/admin/links/${id}`);
}

export async function createPromoLink(formData: FormData): Promise<ActionResult> {
  const me = await requireModule("links", "EDIT");
  const parsed = parseLinkForm(formData);
  if (!parsed.success) return { ok: false, error: "Проверьте поля формы", fieldErrors: flattenZodError(parsed.error) };
  const data = parsed.data;

  if (await prisma.promoLink.findUnique({ where: { slug: data.slug } })) {
    return { ok: false, fieldErrors: { slug: "Такое имя ссылки уже занято" } };
  }
  const promoError = await checkPromo(data.promoId);
  if (promoError) return { ok: false, error: promoError, fieldErrors: { promoId: promoError } };

  const link = await prisma.promoLink.create({ data });
  await audit(me, { section: "links", action: "create", summary: `Создана ссылка «${data.name}» (/go/${data.slug})`, entityId: link.id });
  done();
  return { ok: true, id: link.id };
}

export async function updatePromoLink(id: string, formData: FormData): Promise<ActionResult> {
  const me = await requireModule("links", "EDIT");
  const parsed = parseLinkForm(formData);
  if (!parsed.success) return { ok: false, error: "Проверьте поля формы", fieldErrors: flattenZodError(parsed.error) };
  const data = parsed.data;

  const current = await prisma.promoLink.findUnique({ where: { id } });
  if (!current) return { ok: false, error: "Ссылка не найдена" };
  if (data.slug !== current.slug && (await prisma.promoLink.findUnique({ where: { slug: data.slug } }))) {
    return { ok: false, fieldErrors: { slug: "Такое имя ссылки уже занято" } };
  }
  // По ссылке уже переходили — адрес напечатан или опубликован; меняем только по явному подтверждению
  if (data.slug !== current.slug && current.clicks > 0 && formData.get("confirmSlugChange") !== "1") {
    const error = "Адрес ссылки, по которой уже переходили, меняется только через кнопку «Изменить» с подтверждением";
    return { ok: false, error, fieldErrors: { slug: error } };
  }
  const promoError = await checkPromo(data.promoId);
  if (promoError) return { ok: false, error: promoError, fieldErrors: { promoId: promoError } };

  await prisma.promoLink.update({ where: { id }, data });
  const renamed = data.slug !== current.slug ? ` (адрес изменён: /go/${current.slug} → /go/${data.slug})` : "";
  await audit(me, { section: "links", action: "update", summary: `Изменена ссылка «${data.name}»${renamed}`, entityId: id });
  done(id);
  return { ok: true, id };
}

export async function togglePromoLink(id: string, isActive: boolean): Promise<ActionResult> {
  const me = await requireModule("links", "EDIT");
  const link = await prisma.promoLink.update({ where: { id }, data: { isActive } });
  await audit(me, { section: "links", action: "update", summary: `Ссылка «${link.name}» ${isActive ? "включена" : "выключена"}`, entityId: id });
  done(id);
  return { ok: true };
}

export async function deletePromoLink(id: string): Promise<ActionResult> {
  const me = await requireModule("links", "EDIT");
  const link = await prisma.promoLink.findUnique({ where: { id } });
  if (!link) return { ok: true };
  await prisma.promoLink.delete({ where: { id } });
  await audit(me, { section: "links", action: "delete", summary: `Удалена ссылка «${link.name}» (/go/${link.slug}, переходов: ${link.clicks})`, entityId: id });
  done();
  return { ok: true };
}

export type SlugCheck =
  | { status: "invalid" }
  | { status: "free" }
  | { status: "taken"; name: string; id: string }
  | { status: "former"; kind: "deleted" | "renamed"; at: string; to?: string; misses: number };

/**
 * Проверка адреса ссылки при вводе: свободен, занят другой ссылкой или раньше
 * принадлежал удалённой / переименованной ссылке (тогда старые напечатанные
 * QR-коды начнут вести на новую ссылку).
 */
export async function checkLinkSlug(raw: string, excludeId?: string): Promise<SlugCheck> {
  await requireModule("links", "EDIT");
  const slug = String(raw ?? "").trim().toLowerCase();
  if (!LINK_SLUG_RE.test(slug)) return { status: "invalid" };
  const taken = await prisma.promoLink.findUnique({ where: { slug }, select: { id: true, name: true } });
  if (taken && taken.id !== excludeId) return { status: "taken", name: taken.name, id: taken.id };
  if (taken) return { status: "free" };
  const [audits, misses] = await Promise.all([
    prisma.auditLog.findMany({
      where: formerSlugAuditWhere(slug),
      orderBy: { createdAt: "desc" },
      select: { action: true, summary: true, createdAt: true },
      take: 5,
    }),
    prisma.promoLinkMiss.aggregate({ where: { slug, day: { gte: daysAgo(30) } }, _sum: { hits: true } }),
  ]);
  const history = missHistory(slug, audits);
  if (!history) return { status: "free" };
  return { status: "former", kind: history.kind, at: history.at.toISOString(), to: history.to, misses: misses._sum.hits ?? 0 };
}
