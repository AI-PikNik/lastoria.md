import { describe, expect, it, vi } from "vitest";
import { productAvailability, type RecipeLineLite } from "@/lib/stock-calc";
import { imageFitFor } from "@/lib/image-fit";
import type { CartPricingPromoInput } from "@/lib/pricing";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

describe("товар на сайте по складу", () => {
  const lines: RecipeLineLite[] = [
    { productId: "pizza", variantKey: null, stockItemId: "dough", quantity: 0.3 },
    { productId: "pizza", variantKey: null, stockItemId: "cheese", quantity: 0.2 },
    { productId: "pizza", variantKey: "big", stockItemId: "dough", quantity: 0.5 },
    { productId: "pizza", variantKey: "big", stockItemId: "cheese", quantity: 0.4 },
    { productId: "cola", variantKey: null, stockItemId: "cola", quantity: 1 },
  ];
  const run = (stock: Record<string, number>, products = [
    { id: "pizza", forceShow: false, variantKeys: ["small", "big"] },
    { id: "cola", forceShow: false, variantKeys: [] },
    { id: "coffee", forceShow: false, variantKeys: [] },
    { id: "forced", forceShow: true, variantKeys: [] },
  ]) => productAvailability(products, lines, new Map(Object.entries(stock)));

  it("есть рецепт и остатки — виден; нет рецепта — скрыт; принудительно — виден", () => {
    const a = run({ dough: 10, cheese: 10, cola: 5 });
    expect(a.get("pizza")!.visible).toBe(true);
    expect(a.get("cola")!.visible).toBe(true);
    expect(a.get("coffee")).toMatchObject({ visible: false, reason: "no-recipe" });
    expect(a.get("forced")!.visible).toBe(true);
  });

  it("остаток 0 — скрыт с перечнем того, чего не хватает", () => {
    const a = run({ dough: 10, cheese: 0, cola: 0 });
    expect(a.get("cola")).toMatchObject({ visible: false, reason: "no-stock", missingStockItemIds: ["cola"] });
    expect(a.get("pizza")).toMatchObject({ visible: false, reason: "no-stock" });
    expect(a.get("pizza")!.missingStockItemIds).toContain("cheese");
  });

  it("большой вариант не приготовить — товар виден, вариант скрыт", () => {
    const a = run({ dough: 0.4, cheese: 0.3 });
    expect(a.get("pizza")).toMatchObject({ visible: true, unavailableVariants: ["big"] });
  });
});

describe("скидки для сотрудников", () => {
  const promo = (over: Partial<CartPricingPromoInput>): CartPricingPromoInput => ({
    id: "p", name: "p", type: "PERCENT", value: 10, scope: "CART", targetIds: [], startsAt: new Date(0), endsAt: new Date(4e12),
    isActive: true, stackable: false, channel: "ALL", staffRoles: ["ADMIN", "HALL_MANAGER", "MANAGER"], ...over,
  });
  const promos = [
    promo({ id: "auto" }),
    promo({ id: "site", channel: "SITE" }),
    promo({ id: "staff", channel: "STAFF", staffRoles: ["ADMIN", "HALL_MANAGER"] }),
    promo({ id: "code", code: "SALE" }),
  ];

  it("на сайте: всё, кроме «только админка»; промокод — только если введён", async () => {
    const { promosForCode } = await import("@/lib/pricing-data");
    expect(promosForCode(promos, null).map((p) => p.id)).toEqual(["auto", "site"]);
    expect(promosForCode(promos, "sale").map((p) => p.id)).toEqual(["auto", "site", "code"]);
  });

  it("в админке: выбор по роли; автоматические «сайт и админка» — сами", async () => {
    const { staffSelectablePromos, promosForStaff } = await import("@/lib/pricing-data");
    expect(staffSelectablePromos(promos, "MANAGER").map((p) => p.id)).toEqual(["code"]);
    expect(staffSelectablePromos(promos, "HALL_MANAGER").map((p) => p.id)).toEqual(["staff", "code"]);
    // оператор не может применить «staff», даже если прислал его id
    expect(promosForStaff(promos, "MANAGER", ["staff", "site"]).map((p) => p.id)).toEqual(["auto"]);
    expect(promosForStaff(promos, "ADMIN", ["staff"]).map((p) => p.id)).toEqual(["auto", "staff"]);
  });
});

describe("фото напитков", () => {
  it("напитки и алкоголь — целиком, остальное — заполняет рамку", () => {
    expect(imageFitFor("DRINK")).toBe("contain");
    expect(imageFitFor("ALCOHOL")).toBe("contain");
    expect(imageFitFor("PIZZA")).toBe("cover");
  });
});
