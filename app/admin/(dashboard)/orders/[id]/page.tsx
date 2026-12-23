import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { AutoPrintOnOpen, PrintReceiptButton } from "@/components/admin/print-receipt-button";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { addressPartsOf, emptyAddress, orderAddressText, type AddressValue } from "@/lib/address";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatDateTime, toNumber } from "@/lib/format";
import {
  FULFILLMENT_LABELS,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_COLORS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { OrderActions } from "@/components/admin/order-actions";
import { OrderEditor } from "@/components/admin/order-editor";
import { BackButton } from "@/components/admin/back-button";
import { requireModule } from "@/lib/auth-guard";
import { getProductPickerOptions } from "@/lib/admin-data";
import { LOCALE_LABELS, isLocale } from "@/lib/i18n/locales";
import { getAdminT } from "@/lib/admin-i18n/server";
import { OrderLocationSelect } from "@/components/admin/order-location-select";
import { CONFIRMED_STATUSES } from "@/lib/constants";
import { pickLocalized } from "@/lib/i18n/translate";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const tt = await getAdminT();
  await requireModule("orders");
  const { id } = await params;
  const [order, products, locationRows] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: { items: true, events: { orderBy: { createdAt: "asc" } } },
    }),
    getProductPickerOptions(),
    prisma.location.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, address: true, isActive: true } }),
  ]);
  if (!order) notFound();
  const editable = order.status !== "COMPLETED" && order.status !== "CANCELLED";
  const locationName = (l: { name: unknown; address: string; id: string }) => pickLocalized(l.name, "ru") || l.address || l.id;
  const orderLocation = locationRows.find((l) => l.id === order.locationId);
  // Выбор — среди работающих заведений (и текущего, даже если его выключили)
  const locationChoices = locationRows.filter((l) => l.isActive || l.id === order.locationId).map((l) => ({ id: l.id, name: locationName(l) }));

  const appliedPromos = Array.isArray(order.appliedPromos)
    ? (order.appliedPromos as unknown as { id: string; name: string; discountAmount: number }[])
    : [];

  return (
    <div className="space-y-6">
      <BackButton fallback="/admin/orders" label={tt("Назад")} />
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">
            {tt("Заказ №")} {order.id.slice(-8).toUpperCase()}
          </h1>
          <p className="text-sm text-muted-foreground">{formatDateTime(order.createdAt)}</p>
        </div>
        <Badge variant="outline" className={ORDER_STATUS_COLORS[order.status]}>
          {tt(ORDER_STATUS_LABELS[order.status])}
        </Badge>
      </div>

      <Suspense>
        <AutoPrintOnOpen orderId={order.id} />
      </Suspense>
      <div className="flex flex-wrap items-start gap-2">
        <OrderActions id={order.id} status={order.status} fulfillment={order.fulfillment} />
        <PrintReceiptButton orderId={order.id} size="lg" />
        <Link href={`/admin/receipt/${order.id}`} target="_blank" className={buttonVariants({ variant: "ghost", size: "lg" })}>
          {tt("Открыть чек")}
        </Link>
        {editable && (
          <OrderEditor
            key={order.updatedAt.toISOString()}
            products={products}
            order={{
              id: order.id,
              customerName: order.customerName,
              phone: isPlaceholderPhone(order.phone) ? "" : order.phone,
              email: order.email ?? "",
              fulfillment: order.fulfillment,
              // У старых заказов адрес был одной строкой — переносим его в «Улица»
              address:
                order.addressStreet || order.addressHouse
                  ? (addressPartsOf(order) as AddressValue)
                  : { ...emptyAddress(), street: order.address ?? "" },
              comment: order.comment ?? "",
              paymentMethod: order.paymentMethod,
              deliveryFee: toNumber(order.deliveryFee),
              items: order.items.map((i) => ({
                id: i.id,
                name: i.nameSnapshot,
                variant: (i.variantSnapshot as { name?: string } | null)?.name ?? null,
                isSlice: i.isSlice,
                qty: i.qty,
                unitPrice: toNumber(i.unitPrice),
                lineTotal: toNumber(i.lineTotal),
              })),
            }}
          />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{tt("Позиции")}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between">
                <span>
                  {item.nameSnapshot} × {item.qty}{item.isSlice && tt(" {0}", { 0: tt("кус.") })}
                  {item.variantSnapshot && (
                    <span className="text-muted-foreground">
                      {" "}
                      ({(item.variantSnapshot as unknown as { name: string }).name})
                    </span>
                  )}
                </span>
                <span>{formatMoney(item.lineTotal, "admin")}</span>
              </div>
            ))}
            <div className="space-y-1 border-t border-border pt-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tt("Товары")}</span>
                <span>{formatMoney(order.subtotal, "admin")}</span>
              </div>
              {Number(order.discountTotal) > 0 && (
                <div className="flex justify-between text-primary">
                  <span>{tt("Скидка")}</span>
                  <span>−{formatMoney(order.discountTotal, "admin")}</span>
                </div>
              )}
              {appliedPromos.map((p) => (
                <p key={p.id} className="text-xs text-muted-foreground">
                  {tt("Промо «")}{p.name}»: −{formatMoney(p.discountAmount, "admin")}
                </p>
              ))}
              {Number(order.deliveryFee) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{tt("Доставка")}</span>
                  <span>{formatMoney(order.deliveryFee, "admin")}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span>{tt("Итого")}</span>
                <span>{formatMoney(order.total, "admin")}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{tt("Клиент и доставка")}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label={tt("Имя")} value={order.customerName} />
            <Row label={tt("Телефон")} value={isPlaceholderPhone(order.phone) ? tt("— (без телефона)") : order.phone} />
            {order.source !== "SITE" && (
              <Row label={tt("Источник")} value={tt("{0}{1}", { 0: tt(ORDER_SOURCE_LABELS[order.source]), 1: order.createdByName ? ` · ${tt("оформил(а) {0}", { 0: order.createdByName })}` : "" })} />
            )}
            {order.email && <Row label="Email" value={order.email} />}
            <Row label={tt("Язык клиента")} value={isLocale(order.locale) ? LOCALE_LABELS[order.locale] : order.locale} />
            <Row label={tt("Способ получения")} value={tt(FULFILLMENT_LABELS[order.fulfillment])} />
            {editable && locationChoices.length > 1 ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{tt("Заведение")}</span>
                <OrderLocationSelect
                  orderId={order.id}
                  value={order.locationId ?? ""}
                  locations={locationChoices}
                  stockApplied={CONFIRMED_STATUSES.includes(order.status)}
                />
              </div>
            ) : (
              orderLocation && locationRows.length > 1 && <Row label={tt("Заведение")} value={locationName(orderLocation)} />
            )}
            {order.deliveryZoneName && (
              <Row label={tt("Район")} value={[order.deliveryCityName, order.deliveryZoneName].filter(Boolean).join(", ")} />
            )}
            {orderAddressText(order) && <Row label={tt("Адрес")} value={orderAddressText(order)} />}
            {order.addressIntercom && <Row label={tt("Домофон / код")} value={order.addressIntercom} />}
            {order.ageConfirmed && <Row label="18+" value={tt("Клиент подтвердил возраст — проверьте документ при выдаче")} />}
            <Row label={tt("Оплата")} value={tt(PAYMENT_METHOD_LABELS[order.paymentMethod])} />
            {order.comment && <Row label={tt("Комментарий")} value={order.comment} />}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>{tt("Таймлайн")}</CardTitle></CardHeader>
        <CardContent>
          <ol className="space-y-3 border-l border-border pl-4">
            {order.events.map((event) => (
              <li key={event.id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                <p className="font-medium">
                  {event.fromStatus === event.toStatus ? tt("Заказ изменён") : tt(ORDER_STATUS_LABELS[event.toStatus])}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(event.createdAt)} · {tt(actorLabel(event.actor))}
                  {event.note && ` · ${event.note}`}
                </p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function actorLabel(actor: string) {
  if (actor === "CUSTOMER") return "Клиент";
  if (actor === "ADMIN") return "Оператор";
  return "Система";
}
