import "server-only";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { parseVariants } from "@/lib/variants";
import { productAvailability } from "@/lib/stock-calc";
import { revalidatePublicSite } from "@/lib/admin-data";

/**
 * После изменения склада, рецептов или флага показа: если список скрытых
 * товаров/вариантов изменился — сбросить кеш сайта (иначе страницы меню
 * обновились бы только через 5 минут).
 */
export async function refreshStockVisibility(): Promise<void> {
  try {
    const [products, lines, stock, settings] = await Promise.all([
      prisma.product.findMany({ where: { isActive: true, showOnSite: true }, select: { id: true, forceShowOnSite: true, variants: true } }),
      prisma.recipeLine.findMany({ select: { productId: true, variantKey: true, stockItemId: true, quantity: true } }),
      prisma.stockItem.findMany({ select: { id: true, quantity: true } }),
      prisma.settings.findUnique({ where: { id: "main" }, select: { stockHiddenProducts: true } }),
    ]);
    const availability = productAvailability(
      products.map((p) => ({ id: p.id, forceShow: p.forceShowOnSite, variantKeys: parseVariants(p.variants).map((v) => v.key) })),
      lines.map((l) => ({ ...l, quantity: toNumber(l.quantity) })),
      new Map(stock.map((s) => [s.id, toNumber(s.quantity)]))
    );
    const snapshot = [...availability]
      .flatMap(([id, a]) => (a.visible ? a.unavailableVariants.map((v) => `${id}:${v}`) : [id]))
      .sort();
    const previous = Array.isArray(settings?.stockHiddenProducts) ? (settings.stockHiddenProducts as string[]) : [];
    if (JSON.stringify(previous) === JSON.stringify(snapshot)) return;
    await prisma.settings.upsert({
      where: { id: "main" },
      update: { stockHiddenProducts: snapshot },
      create: { id: "main", stockHiddenProducts: snapshot },
    });
    revalidatePublicSite();
  } catch (error) {
    console.error("[stock-visibility]", error);
  }
}
