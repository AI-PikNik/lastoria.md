import { requireModule } from "@/lib/auth-guard";
import { getProductPickerOptions } from "@/lib/admin-data";
import { getDeliveryCities } from "@/lib/delivery-data";
import { BackButton } from "@/components/admin/back-button";
import { NewOrderForm } from "@/components/admin/new-order-form";
import { getStaffPromoOptions } from "@/lib/actions/staff-orders";
import { getAdminT } from "@/lib/admin-i18n/server";
import { prisma } from "@/lib/prisma";
import { pickLocalized } from "@/lib/i18n/translate";

export const metadata = { title: "Новый заказ" };

/** Заказ по телефону или в зале — администратор и оператор */
export default async function NewOrderPage() {
  const tt = await getAdminT();
  const me = await requireModule("orders", "EDIT");
  const [products, cities, promos, locationRows, zoneRows, user] = await Promise.all([
    getProductPickerOptions(),
    getDeliveryCities("ru"),
    getStaffPromoOptions(),
    prisma.location.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, address: true } }),
    prisma.deliveryZone.findMany({ where: { locationId: { not: null } }, select: { id: true, locationId: true } }),
    prisma.user.findUnique({ where: { id: me.id }, select: { locationId: true } }),
  ]);
  const locations = locationRows.map((l) => ({ id: l.id, name: pickLocalized(l.name, "ru") || l.address || l.id }));
  // По умолчанию — заведение сотрудника (Сотрудники → «Заведение»), иначе первое
  const defaultLocationId = locations.find((l) => l.id === user?.locationId)?.id ?? locations[0]?.id ?? "";
  const zoneLocations = Object.fromEntries(zoneRows.map((z) => [z.id, z.locationId!]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <BackButton fallback="/admin/orders" />
        <h1 className="font-display text-2xl font-bold">{tt("Новый заказ")}</h1>
      </div>
      <NewOrderForm
        products={products}
        cities={cities}
        promos={promos}
        locations={locations}
        defaultLocationId={defaultLocationId}
        zoneLocations={zoneLocations}
      />
    </div>
  );
}
