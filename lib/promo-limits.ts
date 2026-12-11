import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { limitBlocks, type LimitedPromo, type PromoBlockReason } from "@/lib/promo-limits-calc";

export { limitBlocks, isLimited, type PromoBlockReason } from "@/lib/promo-limits-calc";

/** Клиент БД или транзакция (в транзакции счёт идёт после блокировки строк промо) */
type Db = Pick<typeof prisma, "$queryRaw">;

/**
 * Сколько заказов уже оформлено с каждой акцией. Отменённые не считаются —
 * место в лимите освобождается. Ищем по снимку appliedPromos (GIN-индекс).
 */
export async function countPromoUses(ids: string[], db: Db = prisma): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (ids.length === 0) return map;
  const rows = await db.$queryRaw<{ id: string; uses: bigint }[]>`
    SELECT p.id, count(o.id) AS uses
    FROM unnest(${ids}::text[]) AS p(id)
    LEFT JOIN orders o
      ON o."appliedPromos" @> jsonb_build_array(jsonb_build_object('id', p.id))
     AND o.status <> 'CANCELLED'
    GROUP BY p.id`;
  for (const row of rows) map.set(row.id, Number(row.uses));
  return map;
}

/** Акции, которыми этот номер уже воспользовался (не отменённые заказы) */
export async function promosUsedByPhone(phone: string | null | undefined, ids: string[], db: Db = prisma): Promise<Set<string>> {
  if (!phone || isPlaceholderPhone(phone) || ids.length === 0) return new Set();
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT p.id
    FROM unnest(${ids}::text[]) AS p(id)
    JOIN orders o
      ON o."appliedPromos" @> jsonb_build_array(jsonb_build_object('id', p.id))
     AND o.status <> 'CANCELLED'
     AND o.phone = ${phone}`;
  return new Set(rows.map((r) => r.id));
}

/** Какие из акций нельзя применить: лимит исчерпан или номер уже участвовал */
export async function blockedPromos(
  promos: LimitedPromo[],
  phone?: string | null,
  db: Db = prisma
): Promise<Map<string, PromoBlockReason>> {
  const limited = promos.filter((p) => p.maxUses != null || p.onePerPhone);
  if (limited.length === 0) return new Map();
  const [uses, used] = await Promise.all([
    countPromoUses(limited.filter((p) => p.maxUses != null).map((p) => p.id), db),
    promosUsedByPhone(phone, limited.filter((p) => p.onePerPhone).map((p) => p.id), db),
  ]);
  return limitBlocks(limited, uses, used);
}

export class PromoLimitError extends Error {
  constructor(public reason: PromoBlockReason) {
    super(`promo-limit:${reason}`);
  }
}

/**
 * Проверка лимитов внутри транзакции создания заказа. Строки промо блокируются
 * (FOR UPDATE), поэтому два одновременных заказа не займут последнее место
 * вдвоём: второй дождётся первого и увидит его в подсчёте.
 */
export async function lockAndCheckPromoLimits(
  tx: Prisma.TransactionClient,
  promos: LimitedPromo[],
  phone?: string | null
): Promise<void> {
  const limited = promos.filter((p) => p.maxUses != null || p.onePerPhone);
  if (limited.length === 0) return;
  // Лимиты берём из заблокированных строк — их могли изменить в админке только что
  const current = await tx.$queryRaw<LimitedPromo[]>`
    SELECT id, "maxUses", "onePerPhone" FROM promos
    WHERE id = ANY(${limited.map((p) => p.id)}::text[])
    ORDER BY id FOR UPDATE`;
  const blocks = await blockedPromos(current, phone, tx);
  const first = blocks.values().next();
  if (!first.done) throw new PromoLimitError(first.value);
}
