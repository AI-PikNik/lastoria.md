import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { toLocalized } from "@/lib/admin-forms";
import { LocationsManager, type LocationRow } from "@/components/admin/locations-manager";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Заведения" };

export default async function AdminLocationsPage() {
  await requireModule("locations");
  const tt = await getAdminT();
  const rows = await prisma.location.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
  });
  const locations: LocationRow[] = rows.map((l) => ({
    id: l.id,
    name: toLocalized(l.name),
    description: toLocalized(l.description),
    hours: toLocalized(l.hours),
    address: l.address,
    phone: l.phone ?? "",
    mapUrl: l.mapUrl ?? "",
    isActive: l.isActive,
    pickupEnabled: l.pickupEnabled,
    images: l.images.map((img) => ({ id: img.id, url: img.url, caption: toLocalized(img.caption) })),
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Заведения")}</h1>
        <p className="text-sm text-muted-foreground">
          {tt("Точки La Storia на странице")}{" "}
          <Link href="/ru/about" target="_blank" className="text-primary underline-offset-4 hover:underline">
            {tt("«О нас»")}
          </Link>
          {tt(": текст о месте, адрес, телефон, часы и галерея. Когда откроется ещё одна точка — добавьте её здесь. Общий текст страницы — в «Тексты страниц → О нас»; телефон и адрес в шапке, подвале и для Google — в «Настройки → Ресторан».")}
        </p>
      </div>
      <LocationsManager locations={locations} />
    </div>
  );
}
