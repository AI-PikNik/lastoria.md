import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth-guard";
import { getSettings } from "@/lib/settings";
import { formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { orderAddressText } from "@/lib/address";
import { orderNumber } from "@/lib/notifications";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { ReceiptToolbar } from "@/components/admin/receipt-toolbar";

export const metadata = { title: "Чек" };

/**
 * Android (Open ESC/POS): приложение срезает белый хвост страницы и сразу режет
 * ленту, а нож у чекового принтера стоит на 1–1,5 см дальше печатающей головки —
 * последние строки уезжали в начало следующего чека. Поэтому после чека — белый
 * отступ и в самом конце крошечная метка: хвост до неё не срезается, лента
 * протягивается, и нож режет по пустому месту. Метка светло-серая: хвост
 * срезается только по чисто белому, а при переводе в чёрно-белое
 * (Dithering: None — порог 128) она становится белой и на бумагу не попадает.
 */
const CUT_FEED_MM = 25;

/** Служебный чек для кухни и курьера (лента 58 или 80 мм) */
export default async function ReceiptPage({ params, searchParams }: PageProps<"/admin/receipt/[id]">) {
  const staff = await requireStaff();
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
  const money = (v: unknown) => formatMoney(v, "admin");
  const address = orderAddressText(order, undefined, { intercom: true });
  const place = order.source === "IN_STORE" ? "В зале" : FULFILLMENT_LABELS[order.fulfillment];

  return (
    <div className="receipt-page">
      <style>{`
        ${fit ? "@page { margin: 0; }" : `@page { size: ${width}mm auto; margin: 0; }`}
        .receipt-page { background: #e9e6e1; min-height: 100vh; padding: 16px 0; }
        .receipt { width: ${width}mm; margin: 0 auto; padding: 3mm ${width === 58 ? 2 : 4}mm; background: #fff; color: #000; box-sizing: border-box;
          font: ${width === 58 ? 11 : 12.5}px/1.35 Arial, "Helvetica Neue", sans-serif; }
        .receipt h1 { font-size: 1.35em; text-align: center; margin: 0; }
        .receipt .c { text-align: center; }
        .receipt .big { font-size: 1.6em; font-weight: 700; text-align: center; margin: 1mm 0; }
        .receipt hr { border: 0; border-top: 1px dashed #000; margin: 2mm 0; }
        .receipt table { width: 100%; border-collapse: collapse; }
        .receipt td { vertical-align: top; padding: 0.5mm 0; }
        .receipt td.r { text-align: right; white-space: nowrap; padding-left: 2mm; }
        .receipt .row { display: flex; justify-content: space-between; gap: 2mm; }
        .receipt .warn { border: 1.5px solid #000; padding: 1mm; font-weight: 700; text-align: center; margin: 1.5mm 0; }
        .receipt b { font-weight: 700; }
        .cut-feed { display: none; }
        @media print {
          /* Чисто белый фон: иначе термопринтер напечатает фон админки серыми точками,
             а приложение печати не сможет обрезать пустой хвост ленты */
          html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; }
          .receipt-page { background: none; padding: 0; min-height: 0; }
          .no-print { display: none !important; }
          .receipt { margin: 0; }
          ${fit ? `.receipt { width: 100%; padding: 1mm 1.5mm; }
          .cut-feed { display: block; height: ${CUT_FEED_MM}mm; position: relative; }
          .cut-mark { position: absolute; left: 50%; bottom: 0; width: 2mm; height: 0; border-top: 0.5mm solid #d8d8d8; }` : ""}
        }
      `}</style>
      {!embed && <ReceiptToolbar orderId={order.id} width={width} fit={fit} />}
      <div className="receipt">
        <h1>{settings.restaurantName}</h1>
        <p className="c">{settings.restaurantPhone}</p>
        <hr />
        <p className="big">№{orderNumber(order)}</p>
        <p className="c">{formatDateTime(order.createdAt)}</p>
        <p className="c">
          <b>{place}</b>
          {order.source !== "SITE" && ` · ${ORDER_SOURCE_LABELS[order.source]}`}
        </p>
        <hr />
        <p>
          <b>{order.customerName}</b>
          {!isPlaceholderPhone(order.phone) && <><br />{order.phone}</>}
        </p>
        {order.fulfillment === "DELIVERY" && (
          <p>
            {[order.deliveryCityName, order.deliveryZoneName].filter(Boolean).join(", ")}
            {address && <><br /><b>{address}</b></>}
          </p>
        )}
        {order.ageConfirmed && <p className="warn">18+ · ПРОВЕРИТЬ ДОКУМЕНТ</p>}
        <hr />
        <table>
          <tbody>
            {order.items.map((item) => {
              const variant = (item.variantSnapshot as { name?: string } | null)?.name;
              return (
                <tr key={item.id}>
                  <td>
                    <b>{item.qty}{item.isSlice ? " кус." : " ×"}</b> {item.nameSnapshot}
                    {variant && ` (${variant})`}
                  </td>
                  <td className="r">{money(item.lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <hr />
        {toNumber(order.discountTotal) > 0 && (
          <>
            <div className="row"><span>Товары</span><span>{money(order.subtotal)}</span></div>
            <div className="row"><span>Скидка</span><span>−{money(order.discountTotal)}</span></div>
          </>
        )}
        {order.fulfillment === "DELIVERY" && <div className="row"><span>Доставка</span><span>{money(order.deliveryFee)}</span></div>}
        <div className="row" style={{ fontSize: "1.3em", fontWeight: 700 }}><span>ИТОГО</span><span>{money(order.total)}</span></div>
        <p>Оплата: <b>{PAYMENT_METHOD_LABELS[order.paymentMethod]}</b></p>
        {order.comment && (
          <>
            <hr />
            <p><b>Комментарий:</b> {order.comment}</p>
          </>
        )}
        <hr />
        {settings.receiptFooter && <p className="c">{settings.receiptFooter}</p>}
        <p className="c" style={{ fontSize: "0.85em" }}>
          Служебный документ · не является фискальным чеком
          <br />
          {formatDateTime(new Date())} · {staff.name}
        </p>
        {/* Android: протяжка ленты перед обрезкой (см. CUT_FEED_MM) */}
        {fit && (
          <div className="cut-feed" aria-hidden="true">
            <span className="cut-mark" />
          </div>
        )}
      </div>
    </div>
  );
}
