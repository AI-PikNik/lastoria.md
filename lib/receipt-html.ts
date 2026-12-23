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
import { qrSvg } from "@/lib/qr";

export type ReceiptMode = "page" | "fit" | "intent";

/**
 * Копия чека: kitchen — для кухни и курьера (с комментарием к заказу);
 * client — для покупателя: без комментария кухне, с QR-кодом на страницу заказа.
 */
export type ReceiptCopy = "kitchen" | "client";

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
  /** Адрес страницы заказа для QR на копии клиента */
  trackUrl: string;
  /** Заведение заказа (когда заведений несколько) */
  location?: { name: string; address: string } | null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * На Android чек мельче, чтобы выглядел как с компьютера: драйвер Windows
 * ужимает страницу 80 мм в печатные 72 мм — по фото текст там ≈ 0,87 от
 * Android-чека. Заодно короче чек (меньше ленты).
 */
export const ANDROID_SCALE = 0.87;

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Стили чека. width — ширина ленты из настроек (58 / 80); shiftMm — сдвиг
 * печати вправо (у части принтеров головка смещена влево, и справа поле шире).
 */
export function receiptCss(width: 58 | 80, mode: ReceiptMode, shiftMm = 0): string {
  const intent = mode === "intent";
  const k = mode === "page" ? 1 : ANDROID_SCALE;
  // Физические размеры (поля, протяжка) — без масштаба; размеры текста и отступы между строками — с масштабом
  const mmRaw = (v: number) => (intent ? `${round(v * DOTS_PER_MM)}px` : `${round(v)}mm`);
  const mm = (v: number) => mmRaw(v * k);
  const px = (v: number) => (intent ? `${round(v * k * DOTS_PER_PX)}px` : `${round(v * k)}px`);
  const shift = Math.min(Math.max(shiftMm, 0), 8);
  const sides = (side: number) => `${mmRaw(side + shift)}; padding-right: ${mmRaw(Math.max(side - shift, 0))}`;
  const narrow = width === 58;
  const font = `${px(narrow ? 11 : 12.5)}/1.35 Arial, "Helvetica Neue", Roboto, sans-serif`;
  const feed = `
    .cut-feed { display: block; height: ${mmRaw(CUT_FEED_MM)}; position: relative; }`;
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
    .receipt .copy { font-size: 0.8em; font-weight: 700; letter-spacing: 0.08em; text-align: center; border: ${px(1)} solid #000; margin: 0 auto ${mm(1.5)}; padding: ${mm(0.3)} ${mm(2)}; width: max-content; }
    .receipt .qr { display: block; width: ${mm(30)}; height: ${mm(30)}; margin: ${mm(1.5)} auto ${mm(1)}; }
    .receipt .qr svg { width: 100%; height: 100%; display: block; }
    /* Каждая копия — отдельная «страница»: принтер отрезает её от следующей */
    .receipt + .receipt { break-before: page; page-break-before: always; }
    .cut-feed { display: none; }`;

  if (intent) {
    return `${common}
    html, body { margin: 0; padding: 0; background: #fff; }
    .receipt { width: 100%; padding: ${mmRaw(1)} 0 0; padding-left: ${sides(1.5)}; }${feed}`;
  }

  return `${common}
    ${mode === "fit" ? "@page { margin: 0; }" : `@page { size: ${width}mm auto; margin: 0; }`}
    .receipt-page { background: #e9e6e1; min-height: 100vh; padding: 16px 0; }
    .receipt { width: ${width}mm; margin: 0 auto; padding: 3mm 0; padding-left: ${sides(narrow ? 2 : 4)}; }
    @media print {
      /* Чисто белый фон: иначе термопринтер напечатает фон админки серыми точками,
         а приложение печати не сможет обрезать пустой хвост ленты */
      html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; }
      .receipt-page { background: none; padding: 0; min-height: 0; }
      .no-print { display: none !important; }
      .receipt { margin: 0; }
      ${mode === "fit" ? `.receipt { width: 100%; padding: 1mm 0; padding-left: ${sides(1.5)}; }${feed}${mark}` : ""}
    }`;
}

/** Разметка чека: <div class="receipt">…</div> */
export function receiptBodyHtml(data: ReceiptData, mode: ReceiptMode, copy: ReceiptCopy = "kitchen"): string {
  const { order } = data;
  const e = escapeHtml;
  const money = (v: unknown) => e(formatMoney(v, "admin"));
  const address = orderAddressText(order, undefined, { intercom: true });
  const place = order.source === "IN_STORE" ? "В зале" : FULFILLMENT_LABELS[order.fulfillment];
  const out: string[] = [];

  out.push(`<p class="copy">${copy === "client" ? "КОПИЯ КЛИЕНТА" : "КУХНЯ"}</p>`);
  out.push(`<h1>${e(data.restaurantName)}</h1>`, `<p class="c">${e(data.restaurantPhone)}</p>`);
  if (data.location) {
    // Самовывоз: покупателю нужен адрес точки; кухне — какое заведение готовит
    const showAddress = order.fulfillment === "PICKUP" && data.location.address && data.location.address !== data.location.name;
    out.push(`<p class="c"><b>${e(data.location.name)}</b>${showAddress ? `<br>${e(data.location.address)}` : ""}</p>`);
  }
  out.push("<hr>");
  out.push(`<p class="big">№ ${e(data.number)}</p>`, `<p class="c">${e(formatDateTime(order.createdAt))}</p>`);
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
  // Комментарий — для кухни и курьера; покупателю вместо него QR на страницу заказа
  if (copy === "kitchen" && order.comment) out.push("<hr>", `<p><b>Комментарий:</b> ${e(order.comment)}</p>`);
  out.push("<hr>");
  if (copy === "client") {
    out.push(`<div class="qr">${qrSvg(data.trackUrl)}</div>`, `<p class="c small">Статус заказа — отсканируйте код</p>`, "<hr>");
  }
  if (data.receiptFooter) out.push(`<p class="c">${e(data.receiptFooter)}</p>`);
  out.push(`<p class="c small">Служебный документ · не является фискальным чеком<br>${e(formatDateTime(data.printedAt))} · ${e(data.staffName)}</p>`);
  if (mode === "fit") out.push(`<div class="cut-feed" aria-hidden="true"><span class="cut-mark"></span></div>`);
  if (mode === "intent") out.push(`<div class="cut-feed"></div>`);
  return `<div class="receipt">${out.join("")}</div>`;
}

/** Копии для печати: кухня всегда, клиент — если включено в настройках */
export function receiptCopies(clientCopy: boolean): ReceiptCopy[] {
  return clientCopy ? ["kitchen", "client"] : ["kitchen"];
}

/** Все копии подряд (страница чека): между копиями — разрыв страницы, принтер режет */
export function receiptCopiesHtml(data: ReceiptData, mode: ReceiptMode, copies: ReceiptCopy[]): string {
  return copies.map((copy) => receiptBodyHtml(data, mode, copy)).join("");
}

/** HTML-документы для печати без окна (Open ESC/POS, print-intent): по одному на копию, каждая отрезается */
export function receiptDocuments(data: ReceiptData, width: 58 | 80, shiftMm = 0, copies: ReceiptCopy[] = ["kitchen"]): string[] {
  const css = receiptCss(width, "intent", shiftMm);
  return copies.map(
    (copy) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${css}</style></head><body>${receiptBodyHtml(data, "intent", copy)}</body></html>`
  );
}
