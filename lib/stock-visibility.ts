import "server-only";
import { prisma } from "@/lib/prisma";
import { computeSiteAvailability } from "@/lib/site-availability";
import { revalidatePublicSite } from "@/lib/admin-data";

/**
 * После изменения склада, рецептов или флага показа: если список скрытых
 * товаров/вариантов изменился — сбросить кеш сайта (иначе страницы меню
 * обновились бы только через 5 минут).
 */
export async function refreshStockVisibility(): Promise<void> {
  try {
    const [availability, settings] = await Promise.all([
      computeSiteAvailability(),
      prisma.settings.findUnique({ where: { id: "main" }, select: { stockHiddenProducts: true } }),
    ]);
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
