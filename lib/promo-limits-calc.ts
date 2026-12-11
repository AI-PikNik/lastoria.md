/** Лимиты акций — чистая логика без БД (используется и в тестах) */

export type PromoBlockReason = "exhausted" | "used";

export interface LimitedPromo {
  id: string;
  /** Лимит заказов с акцией; null — без лимита */
  maxUses?: number | null;
  /** Один заказ на номер телефона */
  onePerPhone?: boolean;
}

export function isLimited(promo: LimitedPromo): boolean {
  return promo.maxUses != null || !!promo.onePerPhone;
}

/**
 * Какие акции заблокированы: «exhausted» — заказов уже maxUses или больше,
 * «used» — этот номер уже оформлял заказ с акцией. Исчерпанный лимит важнее.
 */
export function limitBlocks(
  promos: LimitedPromo[],
  uses: Map<string, number>,
  usedByPhone: Set<string>
): Map<string, PromoBlockReason> {
  const blocks = new Map<string, PromoBlockReason>();
  for (const promo of promos) {
    if (promo.maxUses != null && (uses.get(promo.id) ?? 0) >= promo.maxUses) blocks.set(promo.id, "exhausted");
    else if (promo.onePerPhone && usedByPhone.has(promo.id)) blocks.set(promo.id, "used");
  }
  return blocks;
}

/** Сколько мест осталось (null — без лимита) */
export function remainingUses(maxUses: number | null | undefined, uses: number): number | null {
  return maxUses == null ? null : Math.max(maxUses - uses, 0);
}
