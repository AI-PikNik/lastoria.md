import { requireModule } from "@/lib/auth-guard";
import { BackButton } from "@/components/admin/back-button";
import { getCategoryOptions, getProductOptions } from "@/lib/admin-data";
import { PromoForm } from "@/components/admin/promo-form";
import { getAdminT } from "@/lib/admin-i18n/server";

export default async function NewPromoPage() {
  await requireModule("promos", "EDIT");
  const tt = await getAdminT();
  const [products, categories] = await Promise.all([
    getProductOptions(),
    getCategoryOptions(),
  ]);

  return (
    <div className="space-y-6">
      <BackButton fallback="/admin/promos" label={tt("Все промо")} />
      <h1 className="font-display text-2xl font-bold">{tt("Новое промо")}</h1>
      <PromoForm products={products} categories={categories} />
    </div>
  );
}
