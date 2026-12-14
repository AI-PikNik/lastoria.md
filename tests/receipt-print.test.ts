import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { asciiJson, buildPrintIntentUrl } from "@/lib/print-intent";
import { ANDROID_SCALE, CUT_FEED_MM, receiptBodyHtml, receiptCopies, receiptCopiesHtml, receiptCss, receiptDocuments, type ReceiptData } from "@/lib/receipt-html";

const data = {
  order: {
    id: "o1",
    source: "IN_STORE",
    fulfillment: "PICKUP",
    customerName: "Гость <script>",
    phone: "guest-1",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ageConfirmed: false,
    items: [{ id: "i1", qty: 1, isSlice: true, nameSnapshot: "Margherita & Co", variantSnapshot: null, lineTotal: 40 }],
    discountTotal: 0,
    subtotal: 40,
    deliveryFee: 0,
    total: 40,
    paymentMethod: "CASH",
    comment: "Без лука — кухне",
  },
  restaurantName: "La Storia",
  restaurantPhone: "+373 00 000 000",
  receiptFooter: null,
  staffName: "Оператор",
  number: "ABC123",
  printedAt: new Date("2026-12-01T10:05:00Z"),
  trackUrl: "https://lastoria.md/ru/order/tok123",
} as unknown as ReceiptData;

describe("служебный чек", () => {
  it("значения экранируются", () => {
    const html = receiptBodyHtml(data, "page");
    expect(html).toContain("Гость &lt;script&gt;");
    expect(html).toContain("Margherita &amp; Co");
    expect(html).not.toContain("<script>");
  });

  it("протяжка ленты: в окне печати Android — с меткой, без окна — просто отступ, на компьютере — нет", () => {
    expect(receiptBodyHtml(data, "page")).not.toContain("cut-feed");
    expect(receiptBodyHtml(data, "fit")).toContain("cut-mark");
    expect(receiptBodyHtml(data, "intent")).toContain("cut-feed");
    expect(receiptBodyHtml(data, "intent")).not.toContain("cut-mark");
    expect(CUT_FEED_MM).toBeLessThan(25);
  });

  it("без окна размеры в точках 203 dpi (шрифт как с компьютера), протяжка в точках", () => {
    const css = receiptCss(80, "intent");
    const r = (v: number) => Math.round(v * 100) / 100;
    expect(css).toContain(`font: ${r(12.5 * ANDROID_SCALE * 203 / 96)}px/1.35`);
    expect(css).toContain(`height: ${r(CUT_FEED_MM * 203 / 25.4)}px`);
    expect(css).not.toMatch(/\d+(\.\d+)?mm/);
  });

  it("сдвиг печати вправо: левое поле больше, правое меньше (не меньше нуля)", () => {
    expect(receiptCss(80, "page", 2.5)).toContain("padding-left: 6.5mm; padding-right: 1.5mm");
    expect(receiptCss(80, "fit", 2.5)).toContain("padding-left: 4mm; padding-right: 0mm");
    expect(receiptCss(80, "page")).toContain("padding-left: 4mm; padding-right: 4mm");
    // на компьютере шрифт прежний, на Android — уменьшен
    expect(receiptCss(80, "page")).toContain("font: 12.5px/1.35");
    expect(receiptCss(80, "fit")).toContain(`font: ${Math.round(12.5 * ANDROID_SCALE * 100) / 100}px/1.35`);
  });

  it("ссылка print-intent разбирается как в Open ESC/POS", async () => {
    const [doc] = receiptDocuments(data, 80);
    const url = await buildPrintIntentUrl([doc]);
    expect(url).toMatch(/^intent:\/\/#Intent;scheme=print-intent;S\.content=[^;]+;end$/);
    const content = decodeURIComponent(/S\.content=([^;]+)/.exec(url)![1]);
    const pages = JSON.parse(gunzipSync(Buffer.from(content, "base64")).toString("utf8"));
    expect(pages).toEqual([doc]);
    expect(pages[0]).toContain("№ ABC123");
  });

  it("русские буквы не ломаются при распаковке кусками по 32 байта (как в Open ESC/POS)", async () => {
    const [doc] = receiptDocuments(data, 80);
    const url = await buildPrintIntentUrl([doc]);
    const content = decodeURIComponent(/S\.content=([^;]+)/.exec(url)![1]);
    const raw = gunzipSync(Buffer.from(content, "base64"));
    // decompress() приложения: new String(data, 0, bytesRead) на каждые 32 байта
    let text = "";
    for (let i = 0; i < raw.length; i += 32) text += raw.subarray(i, i + 32).toString("utf8");
    expect(JSON.parse(text)).toEqual([doc]);
    expect(raw.every((b) => b < 0x80)).toBe(true);
    expect(asciiJson(["Гость · 18+ 🍕"])).toBe(JSON.stringify(["Гость · 18+ 🍕"]).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
    expect(JSON.parse(asciiJson(["Гость · 18+ 🍕"]))).toEqual(["Гость · 18+ 🍕"]);
  });

  it("две копии: кухне — комментарий, клиенту — QR на страницу заказа без комментария", () => {
    expect(receiptCopies(true)).toEqual(["kitchen", "client"]);
    expect(receiptCopies(false)).toEqual(["kitchen"]);
    const kitchen = receiptBodyHtml(data, "page", "kitchen");
    const client = receiptBodyHtml(data, "page", "client");
    expect(kitchen).toContain("Без лука");
    expect(kitchen).toContain("КУХНЯ");
    expect(kitchen).not.toContain("<svg");
    expect(client).not.toContain("Без лука");
    expect(client).toContain("КОПИЯ КЛИЕНТА");
    expect(client).toContain("<svg");
    // Обе копии на одной странице — разрыв страницы между ними (принтер режет)
    expect(receiptCopiesHtml(data, "page", ["kitchen", "client"]).match(/class="receipt"/g)).toHaveLength(2);
    expect(receiptCss(80, "page")).toContain(".receipt + .receipt { break-before: page;");
    // Печать без окна — отдельный документ на каждую копию
    expect(receiptDocuments(data, 80, 0, ["kitchen", "client"])).toHaveLength(2);
  });
});
