import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assignableRoles, canManage, canManageStaff, isSuperAdmin, ROLE_LABELS } from "@/lib/roles";
import { purgeSchema, userCreateSchema, userUpdateSchema } from "@/lib/validation";

describe("роли сотрудников", () => {
  it("кто чем управляет", () => {
    expect(canManage("ADMIN")).toBe(true);
    expect(canManage("HALL_MANAGER")).toBe(true);
    expect(canManage("MANAGER")).toBe(false);
    expect(isSuperAdmin("ADMIN")).toBe(true);
    expect(isSuperAdmin("HALL_MANAGER")).toBe(false);
  });

  it("менеджер зала не трогает администраторов", () => {
    expect(canManageStaff("HALL_MANAGER", "MANAGER")).toBe(true);
    expect(canManageStaff("HALL_MANAGER", "HALL_MANAGER")).toBe(true);
    expect(canManageStaff("HALL_MANAGER", "ADMIN")).toBe(false);
    expect(canManageStaff("ADMIN", "ADMIN")).toBe(true);
    expect(canManageStaff("MANAGER", "MANAGER")).toBe(false);
    expect(assignableRoles("HALL_MANAGER")).toEqual(["HALL_MANAGER", "MANAGER"]);
    expect(assignableRoles("ADMIN")).toEqual(["ADMIN", "HALL_MANAGER", "MANAGER"]);
    expect(assignableRoles("MANAGER")).toEqual([]);
  });

  it("склад — только администратору и менеджеру зала", () => {
    expect(readFileSync("app/admin/(dashboard)/(admin-only)/stock/page.tsx", "utf8")).toContain("await requireAdmin()");
    const actions = readFileSync("lib/actions/stock.ts", "utf8");
    expect(actions).not.toContain("requireStaff");
    const nav = readFileSync("components/admin/sidebar.tsx", "utf8").split("\n").find((l) => l.includes('"/admin/stock"'))!;
    expect(nav).not.toContain("staff: true");
    // «Пора закупить» не уходит операторам
    expect(readFileSync("lib/notifications.ts", "utf8")).toContain('notifyLowStock: true, role: { in: ["ADMIN", "HALL_MANAGER"] }');
  });

  it("роли в базе совпадают с подписями", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const values = schema.match(/enum UserRole \{([^}]+)\}/)![1].trim().split(/\s+/);
    expect(values.sort()).toEqual(Object.keys(ROLE_LABELS).sort());
  });

  it("очистка данных и учётки администраторов проверяются на сервере", () => {
    expect(readFileSync("lib/actions/data-purge.ts", "utf8")).toContain("await requireSuperAdmin()");
    expect(readFileSync("app/admin/(dashboard)/(admin-only)/data/page.tsx", "utf8")).toContain("await requireSuperAdmin()");
    const users = readFileSync("lib/actions/users.ts", "utf8");
    expect(users.match(/canManageStaff\(/g)?.length).toBeGreaterThanOrEqual(3);
  });
});

describe("подтверждение пароля", () => {
  const base = { name: "Иван", email: "ivan@example.com", role: "MANAGER" as const };

  it("новый сотрудник: пароли должны совпадать", () => {
    expect(userCreateSchema.safeParse({ ...base, password: "secret123", passwordConfirm: "secret123" }).success).toBe(true);
    const bad = userCreateSchema.safeParse({ ...base, password: "secret123", passwordConfirm: "secret124" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].path).toEqual(["passwordConfirm"]);
  });

  it("изменение: пустой пароль — не меняется, новый — с подтверждением", () => {
    expect(userUpdateSchema.safeParse({ ...base, isActive: true, password: "", passwordConfirm: "" }).success).toBe(true);
    expect(userUpdateSchema.safeParse({ ...base, isActive: true, password: "newpass12", passwordConfirm: "" }).success).toBe(false);
    expect(userUpdateSchema.safeParse({ ...base, isActive: true, password: "newpass12", passwordConfirm: "newpass12" }).success).toBe(true);
  });
});

describe("очистка данных: форма", () => {
  const ok = { orders: true, customers: false, staff: false, phrase: "удалить", password: "x" };
  it("нужно слово и хотя бы один пункт", () => {
    expect(purgeSchema.safeParse(ok).success).toBe(true);
    expect(purgeSchema.safeParse({ ...ok, phrase: "да" }).success).toBe(false);
    expect(purgeSchema.safeParse({ ...ok, orders: false }).success).toBe(false);
    expect(purgeSchema.safeParse({ ...ok, password: "" }).success).toBe(false);
  });
});

describe("склад: подсказки названий", async () => {
  const { suggestStockNames, normalizeStockName } = await import("@/lib/stock-calc");
  const items = [{ name: "Моцарелла" }, { name: "Мука пшеничная" }, { name: "Coca-Cola 0,5 л" }];
  const catalog = ["Coca-Cola 0,5 л", "Coca-Cola Zero 0,5 л", "Маргарита"];

  it("находит уже существующие и предлагает каталог без дублей", () => {
    const s = suggestStockNames("coca", items, catalog);
    expect(s.existing.map((i) => i.name)).toEqual(["Coca-Cola 0,5 л"]);
    expect(s.catalog).toEqual(["Coca-Cola Zero 0,5 л"]);
    expect(s.exact).toBeNull();
  });

  it("точное совпадение без учёта регистра, ё и пробелов", () => {
    expect(suggestStockNames("  моцарелла ", items, []).exact?.name).toBe("Моцарелла");
    expect(normalizeStockName("Тёртый  СЫР")).toBe("тертый сыр");
  });

  it("сначала совпадения с начала слова, короткий ввод — без подсказок", () => {
    expect(suggestStockNames("м", items, catalog).existing).toEqual([]);
    expect(suggestStockNames("му", items, catalog).existing.map((i) => i.name)).toEqual(["Мука пшеничная"]);
  });

  it("на сервере запрещены дубли названий", () => {
    expect(readFileSync("lib/actions/stock.ts", "utf8")).toContain("normalizeStockName(o.name) === normalizeStockName(d.name)");
  });
});
