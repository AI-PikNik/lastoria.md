import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { globSync } from "node:fs";
import {
  MODULES,
  builtinAccess,
  homeFor,
  moduleForPath,
  nextChisinauMidnight,
  parseOverrides,
  resolveAccess,
  sessionExpiresAt,
  sessionValid,
} from "@/lib/permissions";

describe("права по разделам", () => {
  it("администратор всегда видит и меняет всё, что можно", () => {
    const access = resolveAccess("ADMIN", { HALL_MANAGER: { products: "NONE" } }, { products: "NONE" });
    expect(access.products).toBe("EDIT");
    expect(access.analytics).toBe("VIEW");
    expect(access.log).toBe("VIEW");
  });

  it("без настроек — как было: менеджер зала всё, оператор дашборд и заказы", () => {
    const hall = resolveAccess("HALL_MANAGER");
    expect(MODULES.every((m) => hall[m.key] === m.max)).toBe(true);
    const op = resolveAccess("MANAGER");
    expect(op.dashboard).toBe("VIEW");
    expect(op.orders).toBe("EDIT");
    expect(op.export).toBe("NONE");
    expect(op.products).toBe("NONE");
  });

  it("личное право важнее права роли, роль — важнее встроенного", () => {
    const defaults = { HALL_MANAGER: { export: "NONE" as const, log: "NONE" as const } };
    const hall = resolveAccess("HALL_MANAGER", defaults);
    expect(hall.export).toBe("NONE");
    expect(hall.log).toBe("NONE");
    // ответственному за 1С — выгрузку лично
    expect(resolveAccess("HALL_MANAGER", defaults, { export: "VIEW" }).export).toBe("VIEW");
    expect(resolveAccess("MANAGER", {}, { stock: "VIEW" }).stock).toBe("VIEW");
  });

  it("уровень не выше возможного, мусор из базы отбрасывается", () => {
    expect(resolveAccess("MANAGER", {}, { analytics: "EDIT" }).analytics).toBe("VIEW");
    expect(parseOverrides({ export: "VIEW", hack: "EDIT", orders: "ROOT", log: "EDIT" })).toEqual({ export: "VIEW", log: "VIEW" });
    expect(parseOverrides(null)).toEqual({});
    expect(builtinAccess("MANAGER", "users")).toBe("NONE");
  });

  it("раздел по адресу и первый доступный раздел", () => {
    expect(moduleForPath("/admin")).toBe("dashboard");
    expect(moduleForPath("/admin/products/abc")).toBe("products");
    expect(moduleForPath("/admin/promos")).toBe("promos");
    expect(moduleForPath("/admin/profile")).toBeNull();
    expect(homeFor(resolveAccess("MANAGER"))).toBe("/admin");
    expect(homeFor(resolveAccess("MANAGER", {}, { dashboard: "NONE" }))).toBe("/admin/orders");
    const none = Object.fromEntries(MODULES.map((m) => [m.key, "NONE"]));
    expect(homeFor(resolveAccess("MANAGER", {}, none))).toBe("/admin/profile");
  });
});

describe("срок сеанса", () => {
  const login = new Date("2026-12-14T10:00:00Z"); // 12:00 в Кишинёве (UTC+2)

  it("до полуночи по Кишинёву", () => {
    expect(nextChisinauMidnight(login).toISOString()).toBe("2026-12-14T22:00:00.000Z");
    // Летом UTC+3
    expect(nextChisinauMidnight(new Date("2026-07-01T20:30:00Z")).toISOString()).toBe("2026-07-01T21:00:00.000Z");
    expect(sessionValid("MIDNIGHT", login.getTime(), new Date("2026-12-14T21:59:00Z"))).toBe(true);
    expect(sessionValid("MIDNIGHT", login.getTime(), new Date("2026-12-14T22:00:01Z"))).toBe(false);
  });

  it("часы и дни от входа, «без ограничения»", () => {
    expect(sessionExpiresAt("H8", login)?.toISOString()).toBe("2026-12-14T18:00:00.000Z");
    expect(sessionValid("D30", login.getTime(), new Date("2027-01-12T09:00:00Z"))).toBe(true);
    expect(sessionValid("D30", login.getTime(), new Date("2027-01-14T10:00:01Z"))).toBe(false);
    expect(sessionValid("NEVER", login.getTime(), new Date("2030-01-01T00:00:00Z"))).toBe(true);
  });

  it("«Завершить все сеансы» и старые сеансы без времени входа", () => {
    expect(sessionValid("NEVER", login.getTime(), new Date("2026-12-15T00:00:00Z"), new Date("2026-12-14T11:00:00Z"))).toBe(false);
    expect(sessionValid("NEVER", login.getTime(), new Date("2026-12-15T00:00:00Z"), new Date("2026-12-14T09:00:00Z"))).toBe(true);
    expect(sessionValid("NEVER", undefined, new Date())).toBe(false);
  });
});

describe("проверки прав в коде", () => {
  const pages = globSync("app/admin/(dashboard)/**/page.tsx").filter((f) => !/\/(profile|version|guide|data)\//.test(f));

  it("каждая страница раздела проверяет права, а не только layout", () => {
    expect(pages.length).toBeGreaterThan(25);
    for (const f of pages) expect(readFileSync(f, "utf8"), f).toMatch(/await requireModule\("\w+"/);
  });

  it("действия проверяют право «Изменение», а не роль", () => {
    for (const f of globSync("lib/actions/*.ts")) {
      const code = readFileSync(f, "utf8");
      expect(code, f).not.toMatch(/await requireAdmin(Session)?\(\)/);
    }
    expect(readFileSync("lib/actions/products.ts", "utf8")).toMatch(/requireModule\("products", "EDIT"\)/);
    expect(readFileSync("app/api/export/[dataset]/route.ts", "utf8")).toMatch(/hasAccess\(actor, "export"\)/);
  });

  it("права и срок сеанса меняет только администратор", () => {
    const users = readFileSync("lib/actions/users.ts", "utf8");
    for (const fn of ["setUserAccess", "saveRolePermissions"]) {
      const body = users.slice(users.indexOf(`export async function ${fn}`));
      expect(body.slice(0, 400), fn).toMatch(/if \(!isSuperAdmin\(me\.role\)\) return/);
    }
  });
});
