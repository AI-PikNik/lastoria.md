import { requireModule } from "@/lib/auth-guard";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { LOCALES, type AppLocale } from "@/lib/i18n/locales";
import { missingLocales } from "@/lib/i18n/translate";
import { adminName } from "@/lib/admin-data";
import { Button } from "@/components/ui/button";
import { CategoryEditor } from "@/components/admin/category-editor";
import { CategoryList, type CategoryRow } from "@/components/admin/category-list";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Группы товаров" };

export default async function AdminCategoriesPage() {
  await requireModule("categories");
  const tt = await getAdminT();
  const rows = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { translations: true, _count: { select: { products: true } } },
  });

  const categories: CategoryRow[] = rows.map((c) => {
    const byLocale = new Map(c.translations.map((t) => [t.locale as AppLocale, t]));
    return {
      id: c.id,
      slug: c.slug,
      kind: c.kind,
      analyticsLabel: c.analyticsLabel ?? "",
      isActive: c.isActive,
      showOnHome: c.showOnHome,
      isSystem: c.isSystem,
      requiresAgeConfirm: c.requiresAgeConfirm,
      imageUrl: c.imageUrl,
      name: adminName(c.translations, c.slug),
      productCount: c._count.products,
      missing: missingLocales(c.translations, "name"),
      translations: Object.fromEntries(
        LOCALES.map((l) => {
          const t = byLocale.get(l);
          return [
            l,
            {
              name: t?.name ?? "",
              description: t?.description ?? "",
              seoTitle: t?.seoTitle ?? "",
              seoDescription: t?.seoDescription ?? "",
            },
          ];
        })
      ) as CategoryRow["translations"],
    };
  });

  // Уже придуманные свои группы — подсказки в поле «Своя группа для аналитики»
  const labelSuggestions = [...new Set(rows.map((c) => c.analyticsLabel).filter((l): l is string => !!l))].sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{tt("Группы товаров")}</h1>
          <p className="text-sm text-muted-foreground">
            {tt("Порядок здесь = порядок на сайте. Перетащите строку или используйте стрелки.")}
          </p>
        </div>
        <CategoryEditor
          labelSuggestions={labelSuggestions}
          trigger={
            <Button>
              <Plus /> {tt("Новая группа")}
            </Button>
          }
        />
      </div>
      <CategoryList categories={categories} labelSuggestions={labelSuggestions} />
      <p className="text-xs text-muted-foreground">
        {tt("Стартовые группы и группы с товарами удалить нельзя — их можно скрыть. Пустую свою группу можно удалить.")}
      </p>
    </div>
  );
}
