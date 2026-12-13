/**
 * Раздел «Акции» на сайте — правила без обращения к базе.
 *
 * Флаг «Показывать на сайте» влияет только на витрину: скрытая акция
 * продолжает работать (скидка по коду, автоматически или по ссылке).
 */
import type { Prisma } from "@/lib/generated/prisma/client";

/** Какие акции попадают в раздел «Акции» */
export function showcaseWhere(now: Date): Prisma.PromoWhereInput {
  return {
    showOnSite: true,
    isActive: true,
    startsAt: { lte: now },
    endsAt: { gt: now },
    // «Только админка» на сайте не действует, а «только по ссылке» нельзя получить
    // ни кодом, ни сама собой — обещать её всем посетителям нельзя
    channel: { not: "STAFF" },
    linkOnly: false,
  };
}

/** Можно ли включить показ на сайте: пояснение, если нельзя (null — можно) */
export function showcaseBlockReason(promo: { channel: string; linkOnly: boolean }): string | null {
  if (promo.channel === "STAFF") return "Акция «только админка» на сайте не действует — показывать её покупателям нельзя";
  if (promo.linkOnly) return "Акция «только по рекламной ссылке» не показывается в разделе «Акции»: её получают только по ссылке";
  return null;
}

/** «−20%», «−50 MDL» или «45 MDL» (спец. цена) */
export function discountBadge(type: string, value: number, money: (v: number) => string): string {
  if (type === "PERCENT") return `−${Number.isInteger(value) ? value : value.toFixed(1)}%`;
  if (type === "FIXED") return `−${money(value)}`;
  return money(value);
}
