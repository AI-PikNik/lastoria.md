import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { buildPrintIntentUrl } from "@/lib/print-intent";
import { CUT_FEED_MM, receiptBodyHtml, receiptCss, receiptDocument, type ReceiptData } from "@/lib/receipt-html";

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
    comment: null,
  },
  restaurantName: "La Storia",
  restaurantPhone: "+373 00 000 000",
  receiptFooter: null,
  staffName: "Оператор",
  number: "ABC123",
  printedAt: new Date("2026-12-01T10:05:00Z"),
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

  it("без окна размеры в точках 203 dpi: шрифт 12,5px → 26,4 точки, протяжка в точках", () => {
    const css = receiptCss(80, "intent");
    expect(css).toContain("font: 26.4px/1.35");
    expect(css).toContain(`height: ${(CUT_FEED_MM * 203 / 25.4).toFixed(1)}px`);
    expect(css).not.toMatch(/\d+(\.\d+)?mm/);
  });

  it("ссылка print-intent разбирается как в Open ESC/POS", async () => {
    const doc = receiptDocument(data, 80);
    const url = await buildPrintIntentUrl([doc]);
    expect(url).toMatch(/^intent:\/\/#Intent;scheme=print-intent;S\.content=[^;]+;end$/);
    const content = decodeURIComponent(/S\.content=([^;]+)/.exec(url)![1]);
    const pages = JSON.parse(gunzipSync(Buffer.from(content, "base64")).toString("utf8"));
    expect(pages).toEqual([doc]);
    expect(pages[0]).toContain("№ABC123");
  });
});
