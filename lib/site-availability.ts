import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { parseVariants } from "@/lib/variants";
import { productAvailability, type ProductAvailability } from "@/lib/stock-calc";

/**
 * Какие товары показывать на сайте с учётом склада (lib/stock-calc.ts →
 * productAvailability). Считается один раз на запрос.
 */
export const getSiteAvailability = cache(async (): Promise<Map<string, ProductAvailability>> => {
  const [products, lines, stock] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, showOnSite: true },
      select: { id: true, forceShowOnSite: true, variants: true },
    }),
    prisma.recipeLine.findMany({ select: { productId: true, variantKey: true, stockItemId: true, quantity: true } }),
    prisma.stockItem.findMany({ select: { id: true, quantity: true } }),
  ]);
  return productAvailability(
    products.map((p) => ({ id: p.id, forceShow: p.forceShowOnSite, variantKeys: parseVariants(p.variants).map((v) => v.key) })),
    lines.map((l) => ({ ...l, quantity: toNumber(l.quantity) })),
    new Map(stock.map((s) => [s.id, toNumber(s.quantity)]))
  );
});

/** Товары, скрытые с сайта из-за склада */
export async function getStockHiddenProductIds(): Promise<string[]> {
  const availability = await getSiteAvailability();
  return [...availability].filter(([, a]) => !a.visible).map(([id]) => id);
}

/** Варианты, которые сейчас не приготовить: productId → ключи */
export async function getUnavailableVariants(): Promise<Map<string, Set<string>>> {
  const availability = await getSiteAvailability();
  const map = new Map<string, Set<string>>();
  for (const [id, a] of availability) if (a.unavailableVariants.length) map.set(id, new Set(a.unavailableVariants));
  return map;
}

/**
 * Есть ли на сайте товары 18+ (алкоголь). Если группу «Алкоголь» скрыли или
 * её товары закончились — ссылка «Алкоголь 18+» пропадает из подвала и карты сайта.
 */
export const hasVisibleAgeRestricted = cache(async (): Promise<boolean> => {
  try {
    const hidden = await getStockHiddenProductIds();
    const count = await prisma.product.count({
      where: {
        isActive: true,
        showOnSite: true,
        id: { notIn: hidden },
        category: { isActive: true },
        OR: [{ isAlcohol: true }, { category: { requiresAgeConfirm: true } }, { category: { kind: "ALCOHOL" } }],
      },
    });
    return count > 0;
  } catch {
    // без базы (сборка) — показываем, как раньше
    return true;
  }
});
