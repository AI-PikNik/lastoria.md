import "server-only";
import { prisma } from "@/lib/prisma";
import type { StaffRole } from "@/lib/roles";
import { parseOverrides, resolveAccess, type AccessMap, type AccessOverrides, type ConfigurableRole } from "@/lib/permissions";

/** Права ролей, заданные администратором (не заданное — встроенные значения) */
export async function getRoleDefaults(): Promise<Partial<Record<ConfigurableRole, AccessOverrides>>> {
  const rows = await prisma.rolePermission.findMany();
  const out: Partial<Record<ConfigurableRole, Record<string, string>>> = {};
  for (const row of rows) {
    if (row.role === "ADMIN") continue;
    (out[row.role] ??= {})[row.module] = row.level;
  }
  return { HALL_MANAGER: parseOverrides(out.HALL_MANAGER), MANAGER: parseOverrides(out.MANAGER) };
}

/** Права любого сотрудника (для проверок «кому можно» — склад, уведомления) */
export async function accessOf(
  user: { role: StaffRole; permissions: unknown },
  roleDefaults?: Partial<Record<ConfigurableRole, AccessOverrides>>
): Promise<AccessMap> {
  return resolveAccess(user.role, user.role === "ADMIN" ? {} : (roleDefaults ?? (await getRoleDefaults())), parseOverrides(user.permissions));
}

