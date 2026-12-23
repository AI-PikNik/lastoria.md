/**
 * Раздел «Акции» на сайте — правила без обращения к базе.
 *
 * Флаг «Показывать на сайте» влияет только на витрину: скрытая акция
 * продолжает работать (скидка по коду, автоматически или по ссылке).
 * В разделе — действующие акции и завершённые (истёк срок, закончились
 * места или акцию выключили), пока администратор их не скроет.
 */
import type { Prisma } from "@/lib/generated/prisma/client";

/** Сколько завершённых акций показывать (последние по дате окончания) */
export const ENDED_SHOWCASE_LIMIT = 12;

/** Какие акции попадают в раздел «Акции» (и действующие, и завершённые) */
export function showcaseWhere(now: Date): Prisma.PromoWhereInput {
  return {
    showOnSite: true,
    // Ещё не начавшиеся не показываем — о них покупателю рано знать
    startsAt: { lte: now },
    // «Только админка» на сайте не действует, а «только по ссылке» нельзя получить
    // ни кодом, ни сама собой — обещать её всем посетителям нельзя
    channel: { not: "STAFF" },
    linkOnly: false,
  };
}

export type EndReason = "time" | "limit" | "stopped";

/** Почему акция завершена (null — действует) */
export function showcaseEndReason(
  promo: { isActive: boolean; endsAt: Date },
  remaining: number | null,
  now: Date
): EndReason | null {
  if (promo.endsAt <= now) return "time";
  if (remaining === 0) return "limit";
  if (!promo.isActive) return "stopped";
  return null;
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

/**
 * Порядок действующих акций в разделе «Акции»: закреплённые — первыми, дальше
 * по порядку из админки (меньше — выше), при равенстве — какая раньше
 * заканчивается. Завершённые акции идут отдельным блоком и в этом порядке не участвуют.
 */
export function compareShowcase(
  a: { showcasePinned: boolean; showcaseOrder: number; endsAt: Date; createdAt: Date },
  b: { showcasePinned: boolean; showcaseOrder: number; endsAt: Date; createdAt: Date }
): number {
  if (a.showcasePinned !== b.showcasePinned) return a.showcasePinned ? -1 : 1;
  if (a.showcaseOrder !== b.showcaseOrder) return a.showcaseOrder - b.showcaseOrder;
  if (a.endsAt.getTime() !== b.endsAt.getTime()) return a.endsAt.getTime() - b.endsAt.getTime();
  return b.createdAt.getTime() - a.createdAt.getTime();
}
