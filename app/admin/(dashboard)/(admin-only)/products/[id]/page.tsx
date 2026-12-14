import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { LOCALES, type AppLocale } from "@/lib/i18n/locales";
import { parseVariants } from "@/lib/variants";
import { adminName, getCategoryOptions } from "@/lib/admin-data";
import { ProductForm, type ProductFormValues } from "@/components/admin/product-form";
import { toLocalized } from "@/lib/admin-forms";
import { RecipeEditor } from "@/components/admin/recipe-editor";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Редактирование товара" };

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  await requireModule("products");
  const tt = await getAdminT();
  const { id } = await params;
  const [product, categories, stockItems] = await Promise.all([
    prisma.product.findUnique({ where: { id }, include: { translations: true, recipeLines: true } }),
    getCategoryOptions(),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: [{ section: "asc" }, { name: "asc" }] }),
  ]);
  if (!product) notFound();

  const byLocale = new Map(product.translations.map((t) => [t.locale as AppLocale, t]));
  const gallery = Array.isArray(product.galleryUrls) ? (product.galleryUrls as string[]) : [];
  const images = [product.imageUrl, ...gallery].filter((u, i, all): u is string => !!u && all.indexOf(u) === i);

  const initial: ProductFormValues = {
    slug: product.slug,
    categoryId: product.categoryId,
    price: String(toNumber(product.price)),
    oldPrice: product.oldPrice ? String(toNumber(product.oldPrice)) : "",
    isAlcohol: product.isAlcohol,
    isVegetarian: product.isVegetarian,
    isSpicy: product.isSpicy,
    isActive: product.isActive,
    isFeatured: product.isFeatured,
    showOnSite: product.showOnSite,
    forceShowOnSite: product.forceShowOnSite,
    sellBySlice: product.sellBySlice,
    sliceCount: product.sliceCount != null ? String(product.sliceCount) : "4",
    slicePrice: product.slicePrice != null ? String(toNumber(product.slicePrice)) : "",
    sku: product.sku ?? "",
    sortOrder: String(product.sortOrder),
    images,
    ogImageUrl: product.ogImageUrl,
    variants: parseVariants(product.variants).map((v) => ({
      key: v.key,
      priceDelta: String(v.priceDelta),
      names: toLocalized(v.names),
    })),
    translations: Object.fromEntries(
      LOCALES.map((l) => {
        const t = byLocale.get(l);
        return [
          l,
          {
            name: t?.name ?? "",
            shortDescription: t?.shortDescription ?? "",
            description: t?.description ?? "",
            ingredientsText: t?.ingredientsText ?? "",
            seoTitle: t?.seoTitle ?? "",
            seoDescription: t?.seoDescription ?? "",
            seoKeywords: t?.seoKeywords ?? "",
            shortAnswer: t?.shortAnswer ?? "",
            imageAlt: t?.imageAlt ?? "",
          },
        ];
      })
    ) as ProductFormValues["translations"],
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {tt("Все товары")}
      </Link>
      <h1 className="font-display text-2xl font-bold">{adminName(product.translations, product.slug)}</h1>
      {/* key: после сохранения форма получает свежие данные из БД */}
      <ProductForm key={product.updatedAt.toISOString()} productId={product.id} initial={initial} categories={categories} />

      <section id="recipe" className="scroll-mt-4 space-y-3 rounded-xl border-2 border-border-strong bg-card p-5">
        <div>
          <h2 className="text-lg font-semibold">{tt("Рецепт (склад)")}</h2>
          <p className="text-sm text-muted-foreground">
            {tt("Сколько ингредиентов уходит на одну штуку. При подтверждении заказа это списывается со склада, при отмене — возвращается. Без рецепта товар со склада не списывается.")}
          </p>
        </div>
        <RecipeEditor
          productId={product.id}
          variants={parseVariants(product.variants).map((v) => ({ key: v.key, name: v.names.ru || v.names.ro || v.key }))}
          stockItems={stockItems.map((s) => ({ id: s.id, name: s.name, unit: s.unit, section: s.section ?? "" }))}
          lines={product.recipeLines.map((l) => ({ variantKey: l.variantKey, stockItemId: l.stockItemId, quantity: toNumber(l.quantity) }))}
          slice={product.sellBySlice && product.sliceCount ? { count: product.sliceCount } : null}
        />
      </section>
    </div>
  );
}
