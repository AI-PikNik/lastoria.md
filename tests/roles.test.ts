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
