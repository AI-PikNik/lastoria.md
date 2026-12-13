import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { pickLocalized } from "@/lib/i18n/translate";
import type { AppLocale } from "@/lib/i18n/locales";
import { getCategories, getProductCards, type ProductCardView } from "@/lib/catalog";
import { countPromoUses } from "@/lib/promo-limits";
import { remainingUses } from "@/lib/promo-limits-calc";
import { showcaseWhere } from "@/lib/promo-showcase-calc";

export interface ShowcasePromo {
  id: string;
  title: string;
  description: string;
  imageUrl: string | null;
  type: "PERCENT" | "FIXED" | "PRODUCT_OVERRIDE";
  value: number;
  scope: "PRODUCT" | "CATEGORY" | "PRODUCT_TYPE" | "CART";
  /** Промокод, который нужно ввести в корзине (null — скидка применяется сама) */
  code: string | null;
  minOrderAmount: number | null;
  endsAt: string;
  /** Сколько мест осталось (null — без лимита) */
  remaining: number | null;
  onePerPhone: boolean;
  products: ProductCardView[];
  categories: { name: string; slug: string }[];
}

/** Акции, которые администратор отметил «Показывать на сайте» и которые сейчас действуют */
export const getShowcasePromos = cache(async (locale: AppLocale): Promise<ShowcasePromo[]> => {
  const rows = await prisma.promo.findMany({ where: showcaseWhere(new Date()), orderBy: [{ endsAt: "asc" }, { createdAt: "desc" }] });
  if (rows.length === 0) return [];

  const limited = rows.filter((p) => p.maxUses != null).map((p) => p.id);
  const [uses, categories] = await Promise.all([countPromoUses(limited), getCategories(locale)]);
  const productIds = rows.filter((p) => p.scope === "PRODUCT").flatMap((p) => ids(p.targetIds));
  const cards = productIds.length ? await getProductCards(locale, { id: { in: productIds } }) : [];
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const result: ShowcasePromo[] = [];
  for (const p of rows) {
    const remaining = remainingUses(p.maxUses, uses.get(p.id) ?? 0);
    if (remaining === 0) continue; // мест не осталось — акцию на сайте не показываем
    const targets = ids(p.targetIds);
    const products = p.scope === "PRODUCT" ? targets.map((id) => cardById.get(id)).filter((c): c is ProductCardView => !!c) : [];
    // Все товары акции скрыты или закончились — показывать нечего
    if (p.scope === "PRODUCT" && products.length === 0) continue;
    const groups =
      p.scope === "CATEGORY"
        ? categories.filter((c) => targets.includes(c.id))
        : p.scope === "PRODUCT_TYPE"
        ? categories.filter((c) => targets.includes(c.kind))
        : [];
    if ((p.scope === "CATEGORY" || p.scope === "PRODUCT_TYPE") && groups.length === 0) continue;
    result.push({
      id: p.id,
      title: pickLocalized(p.publicNames, locale, p.name),
      description: pickLocalized(p.descriptions, locale),
      imageUrl: p.imageUrl,
      type: p.type,
      value: toNumber(p.value),
      scope: p.scope,
      code: p.code,
      minOrderAmount: p.minOrderAmount != null ? toNumber(p.minOrderAmount) : null,
      endsAt: p.endsAt.toISOString(),
      remaining,
      onePerPhone: p.onePerPhone,
      products,
      categories: groups.map((c) => ({ name: c.name, slug: c.slug })),
    });
  }
  return result;
});

/** Есть ли что показать в разделе «Акции» — для пункта меню сайта */
export async function hasShowcasePromos(locale: AppLocale): Promise<boolean> {
  return (await getShowcasePromos(locale)).length > 0;
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
