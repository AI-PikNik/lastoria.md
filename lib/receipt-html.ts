/**
 * Служебный чек (кухня, курьер) — разметка и стили одной функцией для всех
 * способов печати:
 *   page   — страница 80/58 мм (компьютер, драйвер Windows);
 *   fit    — по ширине бумаги из приложения печати Android (окно печати);
 *   intent — HTML для Open ESC/POS «без окна» (ссылка print-intent).
 *
 * В режиме intent приложение рисует HTML во встроенном браузере в масштабе
 * 100 %: 1 css-пиксель = 1 точка принтера (203 dpi = 0,125 мм). Поэтому
 * размеры пересчитываются в точки, иначе чек вышел бы вдвое мельче.
 */
import { formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { orderAddressText } from "@/lib/address";
import { isPlaceholderPhone } from "@/lib/staff-order-utils";
import { FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import type { Order, OrderItem } from "@/lib/generated/prisma/client";

export type ReceiptMode = "page" | "fit" | "intent";

/**
 * Протяжка ленты перед обрезкой (fit и intent). Нож чекового принтера стоит на
 * 1–1,5 см дальше печатающей головки, а Open ESC/POS режет сразу после печати —
 * без отступа последние строки уезжали в начало следующего чека.
 */
export const CUT_FEED_MM = 17;

/** Точек на мм и на css-пиксель при 203 dpi */
const DOTS_PER_MM = 203 / 25.4;
const DOTS_PER_PX = 203 / 96;

export interface ReceiptData {
  order: Order & { items: OrderItem[] };
  restaurantName: string;
  restaurantPhone: string;
  receiptFooter: string | null;
  staffName: string;
  number: string;
  printedAt: Date;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Стили чека; width — ширина ленты из настроек (58 / 80) */
export function receiptCss(width: 58 | 80, mode: ReceiptMode): string {
  const intent = mode === "intent";
  const mm = (v: number) => (intent ? `${(v * DOTS_PER_MM).toFixed(1)}px` : `${v}mm`);
  const px = (v: number) => (intent ? `${(v * DOTS_PER_PX).toFixed(1)}px` : `${v}px`);
  const narrow = width === 58;
  const font = `${px(narrow ? 11 : 12.5)}/1.35 Arial, "Helvetica Neue", Roboto, sans-serif`;
  const feed = `
    .cut-feed { display: block; height: ${mm(CUT_FEED_MM)}; position: relative; }`;
  // В окне печати Android приложение срезает белый хвост страницы — светло-серая
  // метка в конце его останавливает (на бумаге при Dithering: None она белая)
  const mark = `
    .cut-mark { position: absolute; left: 50%; bottom: 0; width: 2mm; height: 0; border-top: 0.5mm solid #d8d8d8; }`;

  const common = `
    .receipt { color: #000; background: #fff; box-sizing: border-box; font: ${font}; }
    .receipt p { margin: 0; }
    .receipt h1 { font-size: 1.35em; font-weight: 400; text-align: center; margin: 0; }
    .receipt .c { text-align: center; }
    .receipt .big { font-size: 1.6em; font-weight: 700; text-align: center; margin: ${mm(1)} 0; }
    .receipt hr { border: 0; border-top: ${px(1)} dashed #000; margin: ${mm(2)} 0; }
    .receipt table { width: 100%; border-collapse: collapse; font: inherit; }
    .receipt td { vertical-align: top; padding: ${mm(0.5)} 0; }
    .receipt td.r { text-align: right; white-space: nowrap; padding-left: ${mm(2)}; }
    .receipt .row { display: flex; justify-content: space-between; gap: ${mm(2)}; }
    .receipt .total { font-size: 1.3em; font-weight: 700; }
    .receipt .small { font-size: 0.85em; }
    .receipt .warn { border: ${px(1.5)} solid #000; padding: ${mm(1)}; font-weight: 700; text-align: center; margin: ${mm(1.5)} 0; }
    .receipt b { font-weight: 700; }
    .cut-feed { display: none; }`;

  if (intent) {
    return `${common}
    html, body { margin: 0; padding: 0; background: #fff; }
    .receipt { width: 100%; padding: ${mm(1)} ${mm(1.5)} 0; }${feed}`;
  }

  return `${common}
    ${mode === "fit" ? "@page { margin: 0; }" : `@page { size: ${width}mm auto; margin: 0; }`}
    .receipt-page { background: #e9e6e1; min-height: 100vh; padding: 16px 0; }
    .receipt { width: ${width}mm; margin: 0 auto; padding: 3mm ${narrow ? 2 : 4}mm; }
    @media print {
      /* Чисто белый фон: иначе термопринтер напечатает фон админки серыми точками,
         а приложение печати не сможет обрезать пустой хвост ленты */
      html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; }
      .receipt-page { background: none; padding: 0; min-height: 0; }
      .no-print { display: none !important; }
      .receipt { margin: 0; }
      ${mode === "fit" ? `.receipt { width: 100%; padding: 1mm 1.5mm; }${feed}${mark}` : ""}
    }`;
}

/** Разметка чека: <div class="receipt">…</div> */
export function receiptBodyHtml(data: ReceiptData, mode: ReceiptMode): string {
  const { order } = data;
  const e = escapeHtml;
  const money = (v: unknown) => e(formatMoney(v, "admin"));
  const address = orderAddressText(order, undefined, { intercom: true });
  const place = order.source === "IN_STORE" ? "В зале" : FULFILLMENT_LABELS[order.fulfillment];
  const out: string[] = [];

  out.push(`<h1>${e(data.restaurantName)}</h1>`, `<p class="c">${e(data.restaurantPhone)}</p>`, "<hr>");
  out.push(`<p class="big">№${e(data.number)}</p>`, `<p class="c">${e(formatDateTime(order.createdAt))}</p>`);
  out.push(`<p class="c"><b>${e(place)}</b>${order.source !== "SITE" ? ` · ${e(ORDER_SOURCE_LABELS[order.source])}` : ""}</p>`, "<hr>");
  out.push(`<p><b>${e(order.customerName)}</b>${isPlaceholderPhone(order.phone) ? "" : `<br>${e(order.phone)}`}</p>`);
  if (order.fulfillment === "DELIVERY") {
    const zone = [order.deliveryCityName, order.deliveryZoneName].filter(Boolean).join(", ");
    out.push(`<p>${e(zone)}${address ? `<br><b>${e(address)}</b>` : ""}</p>`);
  }
  if (order.ageConfirmed) out.push(`<p class="warn">18+ · ПРОВЕРИТЬ ДОКУМЕНТ</p>`);
  out.push("<hr>", "<table><tbody>");
  for (const item of order.items) {
    const variant = (item.variantSnapshot as { name?: string } | null)?.name;
    out.push(
      `<tr><td><b>${item.qty}${item.isSlice ? " кус." : " ×"}</b> ${e(item.nameSnapshot)}${variant ? ` (${e(variant)})` : ""}</td><td class="r">${money(item.lineTotal)}</td></tr>`
    );
  }
  out.push("</tbody></table>", "<hr>");
  if (toNumber(order.discountTotal) > 0) {
    out.push(`<div class="row"><span>Товары</span><span>${money(order.subtotal)}</span></div>`);
    out.push(`<div class="row"><span>Скидка</span><span>−${money(order.discountTotal)}</span></div>`);
  }
  if (order.fulfillment === "DELIVERY") out.push(`<div class="row"><span>Доставка</span><span>${money(order.deliveryFee)}</span></div>`);
  out.push(`<div class="row total"><span>ИТОГО</span><span>${money(order.total)}</span></div>`);
  out.push(`<p>Оплата: <b>${e(PAYMENT_METHOD_LABELS[order.paymentMethod])}</b></p>`);
  if (order.comment) out.push("<hr>", `<p><b>Комментарий:</b> ${e(order.comment)}</p>`);
  out.push("<hr>");
  if (data.receiptFooter) out.push(`<p class="c">${e(data.receiptFooter)}</p>`);
  out.push(`<p class="c small">Служебный документ · не является фискальным чеком<br>${e(formatDateTime(data.printedAt))} · ${e(data.staffName)}</p>`);
  if (mode === "fit") out.push(`<div class="cut-feed" aria-hidden="true"><span class="cut-mark"></span></div>`);
  if (mode === "intent") out.push(`<div class="cut-feed"></div>`);
  return `<div class="receipt">${out.join("")}</div>`;
}

/** Полный HTML-документ для печати без окна (Open ESC/POS, print-intent) */
export function receiptDocument(data: ReceiptData, width: 58 | 80): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${receiptCss(width, "intent")}</style></head><body>${receiptBodyHtml(data, "intent")}</body></html>`;
}
