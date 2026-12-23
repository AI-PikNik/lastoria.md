import { notFound } from "next/navigation";
import { receiptLocation } from "@/lib/locations";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { getSettings } from "@/lib/settings";
import { orderNumber } from "@/lib/notifications";
import { receiptCopies, receiptCopiesHtml, receiptCss } from "@/lib/receipt-html";
import { getSiteUrl } from "@/lib/site-url";
import { localizedPath } from "@/lib/i18n/locales";
import { ReceiptToolbar } from "@/components/admin/receipt-toolbar";

export const metadata = { title: "Чек" };

/** Служебный чек для кухни и курьера (лента 58 или 80 мм) */
export default async function ReceiptPage({ params, searchParams }: PageProps<"/admin/receipt/[id]">) {
  const staff = await requireModule("orders");
  const { id } = await params;
  const query = await searchParams;
  const embed = query.embed === "1";
  // Android (Open ESC/POS, RawBT): размер страницы задаёт приложение печати — чек тянется по её ширине.
  // ?fit=1 / ?fit=0 — явная настройка устройства (⚙); без неё на Android режим включается сам.
  const isAndroid = /Android/i.test((await headers()).get("user-agent") ?? "");
  const fit = query.fit === "1" || (query.fit !== "0" && isAndroid);
  const [order, settings] = await Promise.all([
    prisma.order.findUnique({ where: { id }, include: { items: true } }),
    getSettings(),
  ]);
  if (!order) notFound();

  const width = settings.receiptWidth === 58 ? 58 : 80;
  const mode = fit ? "fit" : "page";
  const body = receiptCopiesHtml(
    {
      order,
      restaurantName: settings.restaurantName,
      restaurantPhone: settings.restaurantPhone,
      receiptFooter: settings.receiptFooter,
      staffName: staff.name,
      number: orderNumber(order),
      printedAt: new Date(),
      trackUrl: `${getSiteUrl()}${localizedPath(order.locale, `/order/${order.publicToken}`)}`,
      location: await receiptLocation(order.locationId),
    },
    mode,
    // ?copy=kitchen|client — одна копия (кнопки на странице чека); иначе по настройкам
    query.copy === "kitchen" || query.copy === "client" ? [query.copy] : receiptCopies(settings.receiptClientCopy)
  );

  return (
    <div className="receipt-page">
      <style>{receiptCss(width, mode, settings.receiptShiftMm ?? 0)}</style>
      {!embed && <ReceiptToolbar orderId={order.id} width={width} fit={fit} />}
      {/* Разметка — lib/receipt-html.ts (та же, что для печати без окна); все значения экранированы */}
      <div dangerouslySetInnerHTML={{ __html: body }} />
    </div>
  );
}
