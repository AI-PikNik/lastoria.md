import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { mergeAvailability, stockDiff, type ProductAvailability } from "@/lib/stock-calc";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const read = (p: string) => readFileSync(p, "utf8");
const av = (visible: boolean, unavailableVariants: string[] = []): ProductAvailability => ({
  visible,
  reason: visible ? null : "no-stock",
  unavailableVariants,
  missingStockItemIds: [],
});

describe("видимость товара при нескольких складах", () => {
  it("один склад — без изменений", () => {
    const one = new Map([["p1", av(false)]]);
    expect(mergeAvailability([one])).toBe(one);
  });

  it("товар скрыт, только если его нет ни на одном складе", () => {
    const a = new Map([["p1", av(false)], ["p2", av(false)]]);
    const b = new Map([["p1", av(true)], ["p2", av(false)]]);
    const merged = mergeAvailability([a, b]);
    expect(merged.get("p1")?.visible).toBe(true);
    expect(merged.get("p2")?.visible).toBe(false);
  });

  it("вариант недоступен, только если его нельзя приготовить ни на одном складе, где товар есть", () => {
    const a = new Map([["p1", av(true, ["big", "medium"])]]);
    const b = new Map([["p1", av(true, ["big"])]]);
    const c = new Map([["p1", av(false)]]); // на этом складе товара нет — не влияет
    expect(mergeAvailability([a, b, c]).get("p1")?.unavailableVariants).toEqual(["big"]);
  });
});

describe("списание по складам", () => {
  it("смена заведения: возврат на прежний склад и списание с нового", () => {
    const already = new Map([["whA|cheese", 0.2]]);
    const desired = new Map([["whB|cheese", 0.2]]);
    expect(stockDiff(desired, already)).toEqual(new Map([["whA|cheese", 0.2], ["whB|cheese", -0.2]]));
  });

  it("syncOrderStock считает по паре склад + позиция и склад берёт по заведению заказа", () => {
    const src = read("lib/stock.ts");
    expect(src).toContain("warehouseForLocation(order.locationId)");
    expect(src).toContain('by: ["warehouseId", "stockItemId"]');
    expect(src).toContain("TRANSFER_OUT");
    expect(src).toContain("TRANSFER_IN");
  });
});

describe("миграция 0.26", () => {
  const dir = readdirSync("prisma/migrations").find((d) => d.endsWith("_v026_multi_warehouse"))!;
  const sql = read(`prisma/migrations/${dir}/migration.sql`);

  it("создаёт основной склад и переносит остатки и журнал", () => {
    expect(sql).toContain("'wh_main'");
    expect(sql).toMatch(/INSERT INTO "warehouse_stock"[\s\S]*FROM "stock_items"/);
    expect(sql).toMatch(/UPDATE "stock_movements" SET "warehouseId" = 'wh_main'/);
    expect(sql).toMatch(/DROP COLUMN "quantity"/);
  });
});

describe("заказ получает заведение", () => {
  it("сайт: самовывоз — выбранная точка (обязательна, если точек несколько), доставка — заведение района", () => {
    const src = read("lib/actions/checkout.ts");
    expect(src).toContain("pickupEnabled: true");
    expect(src).toContain("validation.pickupRequired");
    expect(src).toContain("locationId = zone.locationId");
  });

  it("админка: выбранное заведение → район → заведение сотрудника", () => {
    const src = read("lib/actions/staff-orders.ts");
    expect(src).toContain("input.locationId");
    expect(src).toMatch(/select: \{ locationId: true \}/);
  });

  it("тексты точки самовывоза есть на всех языках сайта", () => {
    for (const l of ["ro", "ru", "en", "it"]) {
      const j = JSON.parse(read(`messages/${l}.json`));
      expect(j.checkout.pickupPoint, l).toBeTruthy();
      expect(j.validation.pickupRequired, l).toBeTruthy();
      expect(j.order.pickupPoint, l).toBeTruthy();
    }
  });

  it("выгрузка: колонки «Склад» и «Заведение», фильтр ?wh=", () => {
    const src = read("lib/export-data.ts");
    expect(src).toMatch(/keys: \[[^\]]*"warehouse"\]/);
    expect(src).toMatch(/keys: \[[^\]]*"location"\]/);
    expect(read("app/api/export/[dataset]/route.ts")).toContain('params.get("wh")');
  });
});
