import { requireModule } from "@/lib/auth-guard";
import { BackButton } from "@/components/admin/back-button";
import { getCategoryOptions } from "@/lib/admin-data";
import { ProductForm } from "@/components/admin/product-form";
import { emptyProductForm } from "@/lib/admin-forms";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Новый товар" };

export default async function NewProductPage({ searchParams }: PageProps<"/admin/products/new">) {
  await requireModule("products", "EDIT");
  const tt = await getAdminT();
  const params = await searchParams;
  const categories = await getCategoryOptions();
  const group = typeof params.group === "string" ? params.group : categories[0]?.id ?? "";
  return (
    <div className="space-y-4">
      <BackButton fallback="/admin/products" label={tt("Все товары")} />
      <h1 className="font-display text-2xl font-bold">{tt("Новый товар")}</h1>
      <ProductForm initial={emptyProductForm(group)} categories={categories} />
    </div>
  );
}
