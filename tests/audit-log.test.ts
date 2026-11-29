import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AUDIT_SECTIONS, auditLink, chisinauDayStart, isAuditSection } from "@/lib/audit-labels";

describe("журнал действий", () => {
  it("разделы распознаются, чужие значения — нет", () => {
    expect(isAuditSection("stock")).toBe(true);
    expect(isAuditSection("categories")).toBe(true);
    expect(isAuditSection("toString")).toBe(false);
    expect(isAuditSection("")).toBe(false);
    expect(isAuditSection(undefined)).toBe(false);
  });

  it("все разделы из lib/audit.ts имеют подпись", () => {
    const src = readFileSync("lib/audit.ts", "utf8");
    const union = src.match(/export type AuditSection =([^;]+);/)![1];
    const keys = [...union.matchAll(/"(\w+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(5);
    expect(keys.sort()).toEqual(Object.keys(AUDIT_SECTIONS).sort());
  });

  it("ссылки на объекты", () => {
    expect(auditLink("orders", "status", "o1")).toBe("/admin/orders/o1");
    expect(auditLink("stock", "adjust", "s1")).toBe("/admin/stock?tab=journal&item=s1");
    expect(auditLink("stock", "recipe", "p1")).toBe("/admin/products/p1#recipe");
    expect(auditLink("products", "delete", "p1")).toBeNull();
    expect(auditLink("settings", "update", null)).toBeNull();
  });

  it("день считается по Кишинёву (лето UTC+3, зима UTC+2)", () => {
    expect(chisinauDayStart("2026-07-15")!.toISOString()).toBe("2026-07-14T21:00:00.000Z");
    expect(chisinauDayStart("2026-01-15")!.toISOString()).toBe("2026-01-14T22:00:00.000Z");
    expect(chisinauDayStart("2026-13-40")).toBeNull();
    expect(chisinauDayStart("вчера")).toBeNull();
  });

  it("ключевые действия пишут в журнал", () => {
    const expectAudit = (file: string, fn: string) => {
      const src = readFileSync(file, "utf8");
      const start = src.indexOf(`export async function ${fn}(`);
      expect(start, `${file}: ${fn}`).toBeGreaterThan(-1);
      const next = src.indexOf("\nexport ", start + 10);
      expect(src.slice(start, next === -1 ? undefined : next), `${file}: ${fn}`).toContain("await audit(");
    };
    expectAudit("lib/actions/categories.ts", "updateCategory");
    expectAudit("lib/actions/products.ts", "updateProduct");
    expectAudit("lib/actions/stock.ts", "adjustStockItem");
    expectAudit("lib/actions/stock.ts", "saveRecipe");
    expectAudit("lib/actions/promos.ts", "deletePromo");
    expectAudit("lib/actions/users.ts", "deleteUser");
    expectAudit("lib/actions/staff-orders.ts", "createStaffOrder");
    expectAudit("lib/actions/settings.ts", "updateSettings");
  });
});
