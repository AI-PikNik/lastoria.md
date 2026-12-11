import "server-only";

import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { VISIT_COOKIE, type ClickId } from "@/lib/link-visit";

export interface RecordVisitInput {
  linkId: string;
  click: ClickId | null;
  /** ID перехода из cookie этого браузера (если уже переходил) */
  cookieVisitId?: string | null;
  platform: string;
  country: string | null;
  device: string;
  os: string;
  locale: string;
}

export interface RecordVisitResult {
  /** ID активного перехода — кладём в cookie; null — переход уже «погашен» */
  visitId: string | null;
  /** Ссылку с этим ID клика уже использовали для заказа */
  used: boolean;
  /** Новый уникальный переход (а не повторное открытие) */
  isNew: boolean;
}

/**
 * Учёт уникального перехода. Один человек — один переход до покупки:
 * повторные открытия той же ссылки (тот же ID клика площадки или тот же
 * браузер) только увеличивают счётчик открытий. После заказа переход
 * «погашен»: ссылка с тем же ID клика (например, пересланная другому) больше
 * не даёт акцию «только по ссылке».
 */
export async function recordVisit(input: RecordVisitInput): Promise<RecordVisitResult> {
  const now = new Date();
  if (input.click) {
    const byClick = await prisma.promoLinkVisit.findUnique({
      where: { linkId_clickKey: { linkId: input.linkId, clickKey: input.click.key } },
    });
    if (byClick?.status === "CONVERTED") {
      await prisma.promoLinkVisit.update({ where: { id: byClick.id }, data: { reusedClicks: { increment: 1 }, lastAt: now } });
      return { visitId: null, used: true, isNew: false };
    }
    if (byClick) {
      await prisma.promoLinkVisit.update({ where: { id: byClick.id }, data: { clicks: { increment: 1 }, lastAt: now } });
      return { visitId: byClick.id, used: false, isNew: false };
    }
  }

  // Тот же браузер уже переходил по этой ссылке и ещё не покупал — это повтор, а не новый человек
  if (input.cookieVisitId) {
    const byCookie = await prisma.promoLinkVisit.findFirst({
      where: { id: input.cookieVisitId, linkId: input.linkId, status: "ACTIVE" },
    });
    if (byCookie) {
      await prisma.promoLinkVisit.update({ where: { id: byCookie.id }, data: { clicks: { increment: 1 }, lastAt: now } });
      return { visitId: byCookie.id, used: false, isNew: false };
    }
  }

  try {
    const visit = await prisma.promoLinkVisit.create({
      data: {
        linkId: input.linkId,
        clickKey: input.click?.key ?? null,
        platform: input.platform,
        country: input.country,
        device: input.device,
        os: input.os,
        locale: input.locale,
      },
    });
    return { visitId: visit.id, used: false, isNew: true };
  } catch (error) {
    // Два одновременных открытия с одним ID клика — второе становится повтором первого
    if ((error as { code?: string }).code === "P2002" && input.click) {
      const existing = await prisma.promoLinkVisit.findUnique({
        where: { linkId_clickKey: { linkId: input.linkId, clickKey: input.click.key } },
      });
      if (existing) return { visitId: existing.status === "ACTIVE" ? existing.id : null, used: existing.status !== "ACTIVE", isNew: false };
    }
    throw error;
  }
}

export interface ActiveVisit {
  id: string;
  linkId: string;
  /** Акция ссылки (если ссылка включена) */
  promoId: string | null;
}

/** Активный (не погашенный) переход по ссылке из cookie этого браузера */
export async function getActiveVisit(): Promise<ActiveVisit | null> {
  const id = (await cookies()).get(VISIT_COOKIE)?.value;
  if (!id || id.length > 40) return null;
  const visit = await prisma.promoLinkVisit.findFirst({
    where: { id, status: "ACTIVE" },
    select: { id: true, linkId: true, link: { select: { promoId: true, isActive: true } } },
  });
  if (!visit) return null;
  return { id: visit.id, linkId: visit.linkId, promoId: visit.link.isActive ? visit.link.promoId : null };
}

/**
 * Погасить переход заказом (внутри транзакции создания заказа). Строка
 * блокируется: два заказа из двух вкладок не погасят один переход дважды.
 * Возвращает false, если переход уже погашен.
 */
export async function lockActiveVisit(tx: Prisma.TransactionClient, visitId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM promo_link_visits WHERE id = ${visitId} FOR UPDATE`;
  return rows[0]?.status === "ACTIVE";
}

export async function convertVisit(tx: Prisma.TransactionClient, visitId: string, orderId: string): Promise<void> {
  await tx.promoLinkVisit.update({
    where: { id: visitId },
    data: { status: "CONVERTED", orderId, convertedAt: new Date() },
  });
}

/** Заказ оформлен — cookie перехода больше не нужна */
export async function clearVisitCookie(): Promise<void> {
  try {
    (await cookies()).delete(VISIT_COOKIE);
  } catch {
    // вне server action cookie менять нельзя — не страшно, переход уже погашен
  }
}

export interface Breakdown {
  key: string;
  visits: number;
  orders: number;
}

export interface LinkAnalytics {
  visits: number;
  repeatClicks: number;
  orders: number;
  revenue: number;
  reused: number;
  byPlatform: Breakdown[];
  byCountry: Breakdown[];
  byDevice: Breakdown[];
  byOs: Breakdown[];
  recent: {
    id: string;
    createdAt: Date;
    platform: string;
    country: string | null;
    device: string;
    os: string;
    clicks: number;
    status: "ACTIVE" | "CONVERTED";
    order: { id: string; total: number } | null;
    reusedClicks: number;
  }[];
}

function groupVisits(rows: { key: string | null; converted: boolean }[]): Breakdown[] {
  const map = new Map<string, Breakdown>();
  for (const row of rows) {
    const key = row.key ?? "";
    const entry = map.get(key) ?? { key, visits: 0, orders: 0 };
    entry.visits += 1;
    if (row.converted) entry.orders += 1;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.visits - a.visits || b.orders - a.orders);
}

/** Аналитика ссылки (или всех ссылок) за период */
export async function linkAnalytics(where: { linkId?: string; from?: Date }): Promise<LinkAnalytics> {
  const visits = await prisma.promoLinkVisit.findMany({
    where: { linkId: where.linkId, createdAt: where.from ? { gte: where.from } : undefined },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      platform: true,
      country: true,
      device: true,
      os: true,
      clicks: true,
      status: true,
      reusedClicks: true,
      order: { select: { id: true, total: true, status: true } },
    },
  });
  const converted = (v: (typeof visits)[number]) => v.status === "CONVERTED" && !!v.order && v.order.status !== "CANCELLED";
  const by = (pick: (v: (typeof visits)[number]) => string | null) => groupVisits(visits.map((v) => ({ key: pick(v), converted: converted(v) })));
  return {
    visits: visits.length,
    repeatClicks: visits.reduce((s, v) => s + v.clicks - 1, 0),
    orders: visits.filter(converted).length,
    revenue: visits.filter(converted).reduce((s, v) => s + Number(v.order!.total), 0),
    reused: visits.reduce((s, v) => s + v.reusedClicks, 0),
    byPlatform: by((v) => v.platform),
    byCountry: by((v) => v.country),
    byDevice: by((v) => v.device),
    byOs: by((v) => v.os),
    recent: visits.slice(0, 50).map((v) => ({
      id: v.id,
      createdAt: v.createdAt,
      platform: v.platform,
      country: v.country,
      device: v.device,
      os: v.os,
      clicks: v.clicks,
      status: v.status,
      reusedClicks: v.reusedClicks,
      order: v.order && v.order.status !== "CANCELLED" ? { id: v.order.id, total: Number(v.order.total) } : null,
    })),
  };
}
