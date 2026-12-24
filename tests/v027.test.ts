import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { convertQty, suggestedUnitFactor } from "@/lib/stock-calc";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const read = (p: string) => readFileSync(p, "utf8");

describe("смена единицы позиции склада", () => {
  it("предлагает множитель: кг ↔ г, л ↔ мл; иначе 1 (ошибка выбора)", () => {
    expect(suggestedUnitFactor("KG", "G")).toBe(1000);
    expect(suggestedUnitFactor("G", "KG")).toBe(0.001);
    expect(suggestedUnitFactor("L", "ML")).toBe(1000);
    expect(suggestedUnitFactor("ML", "L")).toBe(0.001);
    expect(suggestedUnitFactor("PCS", "KG")).toBe(1);
    expect(suggestedUnitFactor("KG", "L")).toBe(1);
  });

  it("пересчёт количеств с точностью базы (3 знака)", () => {
    expect(convertQty(2.5, 1000)).toBe(2500);
    expect(convertQty(150, 0.001)).toBe(0.15);
    expect(convertQty(1.5, 0.001)).toBe(0.002);
    expect(convertQty(7, 1)).toBe(7);
  });

  it("обычное сохранение позиции единицу не меняет — только через «Изменить единицу»", () => {
    const src = read("lib/actions/stock.ts");
    expect(src).toMatch(/const \{ unit: _unit, \.\.\.rest \} = data;[\s\S]*stockItem\.update\(\{ where: \{ id \}, data: rest \}\)/);
  });

  it("позиция с историей: у неответственного — заявка, подтверждает ответственный", () => {
    const src = read("lib/actions/stock.ts");
    expect(src).toContain('type: "UNIT_CHANGE"');
    expect(src).toContain("hasHistory && policy.responsibleIds.length > 0 && !policy.responsibleIds.includes(staff.id)");
    expect(src).toContain('if (request.type === "UNIT_CHANGE") return approveUnitChange(request, me)');
  });

  it("пересчитываются остатки, минимумы, рецепты, журнал и ожидающие заявки", () => {
    const src = read("lib/stock.ts");
    for (const table of ["warehouse_stock", "recipe_lines", "stock_movements", "stock_requests"]) expect(src).toContain(`UPDATE "${table}"`);
  });
});

describe("вёрстка: правила проекта", () => {
  it("нет <datalist> — на Android список залипает; подсказки только через SuggestInput", async () => {
    const { execSync } = await import("node:child_process");
    const found = execSync("grep -rln '<datalist' app components || true").toString().trim();
    expect(found).toBe("");
  });

  it("окна перетаскиваются на компьютере за заголовок", () => {
    const src = read("components/ui/dialog.tsx");
    expect(src).toContain("movable = true");
    expect(src).toContain('matchMedia("(min-width: 1024px)")');
  });
});
