import "server-only";

import { prisma } from "@/lib/prisma";
import { countPromoUses } from "@/lib/promo-limits";
import { chisinauToday } from "@/lib/promo-link";
import type { PromoOption } from "@/components/admin/promo-link-form";

/** Начало периода «последние N дней» по Кишинёву (включая сегодня), как дата для колонки @db.Date */
export function daysAgo(days: number, now: Date = new Date()): Date {
  const today = new Date(`${chisinauToday(now)}T00:00:00Z`);
  return new Date(today.getTime() - (days - 1) * 86_400_000);
}

/** Переходы за последние 7 и 30 дней по каждой ссылке */
export async function linkPeriodClicks(ids: string[]): Promise<Map<string, { d7: number; d30: number }>> {
  const map = new Map<string, { d7: number; d30: number }>();
  if (ids.length === 0) return map;
  const from7 = daysAgo(7);
  const rows = await prisma.promoLinkDay.findMany({
    where: { linkId: { in: ids }, day: { gte: daysAgo(30) } },
    select: { linkId: true, day: true, clicks: true },
  });
  for (const row of rows) {
    const entry = map.get(row.linkId) ?? { d7: 0, d30: 0 };
    entry.d30 += row.clicks;
    if (row.day >= from7) entry.d7 += row.clicks;
    map.set(row.linkId, entry);
  }
  return map;
}

/** Акции, которые можно привязать к ссылке: с промокодом и действующие на сайте */
export async function getLinkPromoOptions(): Promise<PromoOption[]> {
  const promos = await prisma.promo.findMany({
    where: { code: { not: null }, channel: { not: "STAFF" } },
    orderBy: { createdAt: "desc" },
  });
  const uses = await countPromoUses(promos.filter((p) => p.maxUses != null).map((p) => p.id));
  const now = new Date();
  return promos.map((p) => {
    const used = uses.get(p.id) ?? 0;
    const status = !p.isActive
      ? "выключена"
      : p.endsAt < now
        ? "истекла"
        : p.startsAt > now
          ? "ещё не началась"
          : p.maxUses != null && used >= p.maxUses
            ? "лимит исчерпан"
            : p.maxUses != null
              ? "действует, осталось {0} из {1}"
              : "действует";
    // Текст статуса — ключ перевода админки, числа подставляются при выводе
    const statusValues = p.maxUses != null ? { 0: p.maxUses - used, 1: p.maxUses } : undefined;
    return { id: p.id, name: p.name, code: p.code!, status, statusValues };
  });
}

/** Заказы с акцией: количество и сумма (без отменённых) */
export async function promoOrderStats(promoId: string): Promise<{ orders: number; revenue: number }> {
  const rows = await prisma.$queryRaw<{ orders: bigint; revenue: string | null }[]>`
    SELECT count(*) AS orders, sum(total)::text AS revenue FROM orders
    WHERE "appliedPromos" @> jsonb_build_array(jsonb_build_object('id', ${promoId}::text))
      AND status <> 'CANCELLED'`;
  return { orders: Number(rows[0]?.orders ?? 0), revenue: Number(rows[0]?.revenue ?? 0) };
}
