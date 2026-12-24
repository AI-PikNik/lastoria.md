/**
 * Какие ключевые условия действующей акции меняются при сохранении — чтобы
 * админка переспросила: покупатели увидят новые условия сразу.
 */
export interface PromoTerms {
  code: string;
  type: string;
  value: number;
  scope: string;
  targetIds: string[];
  /** Комплект: штук в комплекте */
  bundleQty: number | null;
  minOrderAmount: number | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  maxUses: number | null;
  onePerPhone: boolean;
  linkOnly: boolean;
  channel: string;
}

/** Подписи условий (русские ключи — переводятся в админке) */
export const PROMO_TERM_LABELS: Record<keyof PromoTerms, string> = {
  code: "промокод",
  type: "тип скидки",
  value: "размер скидки",
  scope: "область действия",
  targetIds: "товары или группы",
  bundleQty: "состав комплекта",
  minOrderAmount: "минимальная сумма заказа",
  startsAt: "начало действия",
  endsAt: "окончание действия",
  isActive: "включена / выключена",
  maxUses: "лимит участников",
  onePerPhone: "один заказ на номер",
  linkOnly: "только по рекламной ссылке",
  channel: "где действует",
};

function toMinute(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  d.setUTCSeconds(0, 0);
  return d.toISOString();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function promoTermChanges(before: PromoTerms, after: PromoTerms): (keyof PromoTerms)[] {
  const norm = (t: PromoTerms): PromoTerms => ({
    ...t,
    code: t.code.trim().toUpperCase(),
    targetIds: [...t.targetIds].sort(),
    value: Number(t.value),
    minOrderAmount: t.minOrderAmount == null || Number.isNaN(Number(t.minOrderAmount)) ? null : Number(t.minOrderAmount),
    bundleQty: t.bundleQty == null || Number.isNaN(Number(t.bundleQty)) ? null : Number(t.bundleQty),
    maxUses: t.maxUses == null || Number.isNaN(Number(t.maxUses)) ? null : Number(t.maxUses),
    // Форма отправляет время с точностью до минуты
    startsAt: toMinute(t.startsAt),
    endsAt: toMinute(t.endsAt),
  });
  const a = norm(before);
  const b = norm(after);
  return (Object.keys(PROMO_TERM_LABELS) as (keyof PromoTerms)[]).filter((key) => !same(a[key], b[key]));
}

/** Акция действует прямо сейчас: включена и в периоде */
export function promoRunning(terms: Pick<PromoTerms, "isActive" | "startsAt" | "endsAt">, now: Date = new Date()): boolean {
  if (!terms.isActive) return false;
  const start = new Date(terms.startsAt);
  const end = new Date(terms.endsAt);
  return !(start > now) && !(end < now);
}
