import "server-only";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { pickTranslation } from "@/lib/i18n/translate";
import { invalidateMessagesCache } from "@/lib/i18n/messages";
import { parseVariants } from "@/lib/variants";

/** Название для админки: русский → румынский → любой заполненный язык */
export function adminName(rows: { locale: string; name: string }[], fallback = "—"): string {
  return pickTranslation(rows, "ru", ["name"] as const).values.name || fallback;
}

export async function getCategoryOptions() {
  const rows = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { translations: true },
  });
  return rows.map((c) => ({ id: c.id, name: adminName(c.translations, c.slug), kind: c.kind, isActive: c.isActive }));
}

export async function getProductOptions() {
  const rows = await prisma.product.findMany({
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    include: { translations: true },
  });
  return rows.map((p) => ({ id: p.id, name: adminName(p.translations, p.slug), categoryId: p.categoryId, isActive: p.isActive }));
}

/**
 * Сбросить кэш публичного сайта после правок в админке: все страницы всех
 * языков, sitemap и /llms.txt пересоберутся при следующем запросе.
 */
export function revalidatePublicSite() {
  revalidatePath("/[locale]", "layout");
  revalidatePath("/sitemap.xml");
  revalidatePath("/llms.txt");
  revalidatePath("/manifest.webmanifest");
}

export function revalidateTranslations() {
  invalidateMessagesCache();
  revalidatePublicSite();
}

export interface ProductPickerOption {
  id: string;
  name: string;
  price: number;
  variants: { key: string; name: string; priceDelta: number }[];
  /** Группа (для поиска и разделов в «Новом заказе») */
  categoryId: string;
  categoryName: string;
  imageUrl: string | null;
  /** false — позиция «только в зале» */
  showOnSite: boolean;
  ageRestricted: boolean;
  /** Продажа кусками: цена куска и число кусков */
  slice: { price: number; count: number } | null;
}

/** Активные товары для добавления в заказ (названия на русском) */
export async function getProductPickerOptions(): Promise<ProductPickerOption[]> {
  const rows = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    include: { translations: true, category: { include: { translations: true } } },
  });
  return rows.map((p) => ({
    id: p.id,
    name: adminName(p.translations, p.slug),
    price: Number(p.price),
    categoryId: p.categoryId,
    categoryName: adminName(p.category.translations, p.category.slug),
    imageUrl: p.imageUrl,
    showOnSite: p.showOnSite,
    ageRestricted: p.isAlcohol || p.category.requiresAgeConfirm,
    slice:
      p.sellBySlice && p.slicePrice != null && p.sliceCount != null
        ? { price: Number(p.slicePrice), count: p.sliceCount }
        : null,
    variants: parseVariants(p.variants).map((v) => ({
      key: v.key,
      name: v.names.ru || v.names.ro || v.key,
      priceDelta: v.priceDelta,
    })),
  }));
}
