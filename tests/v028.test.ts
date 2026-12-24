import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("своя выборка позиций на каждом складе", () => {
  it("миграция закрепляет позиции без склада за основным складом", () => {
    const dir = readdirSync("prisma/migrations").find((d) => d.endsWith("_v028_warehouse_items"))!;
    const sql = read(`prisma/migrations/${dir}/migration.sql`);
    expect(sql).toMatch(/INSERT INTO "warehouse_stock"/);
    expect(sql).toMatch(/NOT EXISTS/);
    expect(sql).toMatch(/"isDefault" DESC/);
  });

  it("страница склада показывает позиции этого склада; при одном складе — все", () => {
    const src = read("app/admin/(dashboard)/(admin-only)/stock/page.tsx");
    expect(src).toContain("inWarehouse: !multi || balances.has(r.id)");
    expect(src).toContain("<BuyList items={here} />");
  });

  it("убрать со склада: только нулевой остаток, без заявок и не с последнего склада", () => {
    const src = read("lib/actions/stock.ts");
    expect(src).toContain("export async function removeItemFromWarehouse");
    expect(src).toContain("toNumber(here.quantity) !== 0");
    expect(src).toContain("rows.length < 2");
  });

  it("выгрузка остатков — только позиции из выборки склада", () => {
    expect(read("lib/export-data.ts")).toContain("if (!b) continue;");
  });
});
