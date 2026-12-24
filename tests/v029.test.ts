import { describe, expect, it } from "vitest";
import { calculateCartPricing, type CartPricingItemInput, type CartPricingPromoInput } from "@/lib/pricing";

const item = (productId: string, unitPrice: number, qty = 1, categoryId = "pizza"): CartPricingItemInput => ({
  id: productId,
  productId,
  categoryId,
  kind: "PIZZA",
  unitPrice,
  qty,
});
const promo = (patch: Partial<CartPricingPromoInput>): CartPricingPromoInput => ({
  id: "p",
  name: "Pizza Party",
  type: "BUNDLE",
  value: 350,
  scope: "PRODUCT",
  targetIds: ["marg", "vegan", "diav"],
  bundleQty: null,
  startsAt: "2026-01-01",
  endsAt: "2027-01-01",
  isActive: true,
  stackable: false,
  ...patch,
});
const now = new Date("2026-12-24T12:00:00Z");

describe("комплект за фиксированную цену", () => {
  it("все три пиццы в корзине — платим 350 вместо 360", () => {
    const r = calculateCartPricing([item("marg", 100), item("vegan", 130), item("diav", 130)], [promo({})], now);
    expect(r.total).toBe(350);
    expect(r.discountTotal).toBe(10);
  });

  it("не хватает одной пиццы комплекта — скидки нет (а не бесплатная пицца)", () => {
    expect(calculateCartPricing([item("marg", 100)], [promo({})], now).total).toBe(100);
    expect(calculateCartPricing([item("marg", 100), item("diav", 130)], [promo({})], now).total).toBe(230);
  });

  it("два полных комплекта и лишняя пицца", () => {
    const r = calculateCartPricing([item("marg", 100, 3), item("vegan", 130, 2), item("diav", 130, 2)], [promo({})], now);
    // 2 комплекта по 350 + лишняя Маргарита 100
    expect(r.total).toBe(800);
  });

  it("любые 3 пиццы группы за 350: берутся самые дорогие, остальные по обычной цене", () => {
    const p = promo({ scope: "CATEGORY", targetIds: ["pizza"], bundleQty: 3 });
    const r = calculateCartPricing([item("a", 150), item("b", 140), item("c", 130), item("d", 90)], [p], now);
    // 150+140+130 = 420 → 350, + 90
    expect(r.total).toBe(440);
    // двух пицц мало для комплекта
    expect(calculateCartPricing([item("a", 150), item("b", 140)], [p], now).total).toBe(290);
  });

  it("комплект дешевле цены акции — скидки нет", () => {
    const p = promo({ scope: "CATEGORY", targetIds: ["pizza"], bundleQty: 3, value: 400 });
    expect(calculateCartPricing([item("a", 100), item("b", 100), item("c", 100)], [p], now).total).toBe(300);
  });

  it("скидка делится между штуками пропорционально цене", () => {
    const r = calculateCartPricing([item("marg", 100), item("vegan", 130), item("diav", 130)], [promo({})], now);
    const sum = r.items.reduce((s, i) => s + i.lineTotal, 0);
    expect(Math.round(sum * 100) / 100).toBe(350);
    expect(r.items[0].discount).toBeCloseTo(2.78, 2);
  });
});
