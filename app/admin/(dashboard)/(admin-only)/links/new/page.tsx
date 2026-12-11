import { getCategoryOptions, getProductOptions } from "@/lib/admin-data";
import { getLinkPromoOptions } from "@/lib/promo-links-data";
import { getSiteUrl } from "@/lib/site-url";
import { PromoLinkForm } from "@/components/admin/promo-link-form";

export const metadata = { title: "Новая ссылка" };

export default async function NewPromoLinkPage() {
  const [categories, products, promos] = await Promise.all([getCategoryOptions(), getProductOptions(), getLinkPromoOptions()]);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Новая ссылка / QR-код</h1>
      <PromoLinkForm siteUrl={getSiteUrl()} categories={categories} products={products} promos={promos} />
    </div>
  );
}
