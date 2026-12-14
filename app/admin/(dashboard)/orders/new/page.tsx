import { requireModule } from "@/lib/auth-guard";
import { getProductPickerOptions } from "@/lib/admin-data";
import { getDeliveryCities } from "@/lib/delivery-data";
import { BackButton } from "@/components/admin/back-button";
import { NewOrderForm } from "@/components/admin/new-order-form";
import { getStaffPromoOptions } from "@/lib/actions/staff-orders";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Новый заказ" };

/** Заказ по телефону или в зале — администратор и оператор */
export default async function NewOrderPage() {
  const tt = await getAdminT();
  await requireModule("orders", "EDIT");
  const [products, cities, promos] = await Promise.all([getProductPickerOptions(), getDeliveryCities("ru"), getStaffPromoOptions()]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <BackButton fallback="/admin/orders" />
        <h1 className="font-display text-2xl font-bold">{tt("Новый заказ")}</h1>
      </div>
      <NewOrderForm products={products} cities={cities} promos={promos} />
    </div>
  );
}
