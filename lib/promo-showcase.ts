import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { pickLocalized } from "@/lib/i18n/translate";
import type { AppLocale } from "@/lib/i18n/locales";
import { getCategories, getProductCards, type ProductCardView } from "@/lib/catalog";
import { countPromoUses } from "@/lib/promo-limits";
import { remainingUses } from "@/lib/promo-limits-calc";
import { compareShowcase, ENDED_SHOWCASE_LIMIT, showcaseEndReason, showcaseWhere, type EndReason } from "@/lib/promo-showcase-calc";

interface ShowcaseBase {
  id: string;
  title: string;
  description: string;
  imageUrl: string | null;
  type: "PERCENT" | "FIXED" | "PRODUCT_OVERRIDE" | "BUNDLE";
  /** Комплект: штук в комплекте (null — все выбранные товары) */
  bundleQty: number | null;
  value: number;
  startsAt: string;
  endsAt: string;
}

export interface ShowcasePromo extends ShowcaseBase {
  scope: "PRODUCT" | "CATEGORY" | "PRODUCT_TYPE" | "CART";
  /** Промокод, который нужно ввести в корзине (null — скидка применяется сама) */
  code: string | null;
  minOrderAmount: number | null;
  /** Сколько мест осталось (null — без лимита) */
  remaining: number | null;
  onePerPhone: boolean;
  products: ProductCardView[];
  categories: { name: string; slug: string }[];
}

export interface EndedPromo extends ShowcaseBase {
  reason: EndReason;
}

export interface Showcase {
  active: ShowcasePromo[];
  ended: EndedPromo[];
}

/** Раздел «Акции»: действующие и завершённые акции, отмеченные «Показывать на сайте» */
export const getShowcase = cache(async (locale: AppLocale): Promise<Showcase> => {
  const now = new Date();
  const rows = await prisma.promo.findMany({ where: showcaseWhere(now), orderBy: [{ endsAt: "asc" }, { createdAt: "desc" }] });
  if (rows.length === 0) return { active: [], ended: [] };

  const uses = await countPromoUses(rows.filter((p) => p.maxUses != null).map((p) => p.id));
  const classified = rows.map((p) => {
    const remaining = remainingUses(p.maxUses, uses.get(p.id) ?? 0);
    return { p, remaining, reason: showcaseEndReason(p, remaining, now) };
  });
  // Закреплённые и порядок из админки; завершённые — отдельно, без закрепления
  const running = classified.filter((c) => c.reason === null).sort((a, b) => compareShowcase(a.p, b.p));

  const [categories, cards] = await Promise.all([
    running.some((c) => c.p.scope === "CATEGORY" || c.p.scope === "PRODUCT_TYPE") ? getCategories(locale) : Promise.resolve([]),
    (async () => {
      const productIds = running.filter((c) => c.p.scope === "PRODUCT").flatMap((c) => ids(c.p.targetIds));
      return productIds.length ? getProductCards(locale, { id: { in: productIds } }) : [];
    })(),
  ]);
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const base = (p: (typeof rows)[number]): ShowcaseBase => ({
    id: p.id,
    title: pickLocalized(p.publicNames, locale, p.name),
    description: pickLocalized(p.descriptions, locale),
    imageUrl: p.imageUrl,
    type: p.type,
    bundleQty: p.bundleQty,
    value: toNumber(p.value),
    startsAt: p.startsAt.toISOString(),
    endsAt: p.endsAt.toISOString(),
  });

  const active: ShowcasePromo[] = running.map(({ p, remaining }) => {
    const targets = ids(p.targetIds);
    return {
      ...base(p),
      scope: p.scope,
      code: p.code,
      minOrderAmount: p.minOrderAmount != null ? toNumber(p.minOrderAmount) : null,
      remaining,
      onePerPhone: p.onePerPhone,
      // Скрытые и закончившиеся товары не показываем — карточка ведёт в меню
      products: p.scope === "PRODUCT" ? targets.map((id) => cardById.get(id)).filter((c): c is ProductCardView => !!c) : [],
      categories: (p.scope === "CATEGORY"
        ? categories.filter((c) => targets.includes(c.id))
        : p.scope === "PRODUCT_TYPE"
        ? categories.filter((c) => targets.includes(c.kind))
        : []
      ).map((c) => ({ name: c.name, slug: c.slug })),
    };
  });

  const ended: EndedPromo[] = classified
    .filter((c): c is typeof c & { reason: EndReason } => c.reason !== null)
    // Свежие завершённые — первыми; дата «окончания» для исчерпанного лимита — дата из акции
    .sort((a, b) => b.p.endsAt.getTime() - a.p.endsAt.getTime())
    .slice(0, ENDED_SHOWCASE_LIMIT)
    .map(({ p, reason }) => ({ ...base(p), reason }));

  return { active, ended };
});

function ids(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
