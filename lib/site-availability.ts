import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { parseVariants } from "@/lib/variants";
import { mergeAvailability, productAvailability, type ProductAvailability } from "@/lib/stock-calc";
import { siteWarehouseIds, stockByWarehouse } from "@/lib/warehouses";

/**
 * Какие товары показывать на сайте с учётом склада (lib/stock-calc.ts →
 * productAvailability). Считается один раз на запрос.
 */
/**
 * Видимость товаров на сайте без кеша: по каждому складу, обслуживающему
 * заведения, и объединённо (товар виден, если его можно приготовить хоть где-то).
 */
export async function computeSiteAvailability(): Promise<Map<string, ProductAvailability>> {
  const warehouseIds = await siteWarehouseIds();
  const [products, lines, stock] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, showOnSite: true },
      select: { id: true, forceShowOnSite: true, variants: true },
    }),
    prisma.recipeLine.findMany({ select: { productId: true, variantKey: true, stockItemId: true, quantity: true } }),
    stockByWarehouse(warehouseIds),
  ]);
  const input = products.map((p) => ({ id: p.id, forceShow: p.forceShowOnSite, variantKeys: parseVariants(p.variants).map((v) => v.key) }));
  const recipe = lines.map((l) => ({ ...l, quantity: toNumber(l.quantity) }));
  return mergeAvailability(warehouseIds.map((id) => productAvailability(input, recipe, stock.get(id) ?? new Map())));
}

export const getSiteAvailability = cache(computeSiteAvailability);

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
