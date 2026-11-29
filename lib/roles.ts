/** Роли сотрудников — общие правила для сервера и интерфейса (без обращения к базе) */

export type StaffRole = "ADMIN" | "HALL_MANAGER" | "MANAGER";

export const ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: "Администратор",
  HALL_MANAGER: "Менеджер зала",
  MANAGER: "Оператор",
};

export const ROLE_HINTS: Record<StaffRole, string> = {
  ADMIN: "полный доступ, очистка данных, управление администраторами",
  HALL_MANAGER: "всё, кроме очистки данных и учёток администраторов",
  MANAGER: "дашборд, заказы, склад",
};

/** Порядок в списках: от старшей роли к младшей */
export const ROLE_ORDER: StaffRole[] = ["ADMIN", "HALL_MANAGER", "MANAGER"];

/** Доступ к управлению: каталог, цены, промо, настройки, сотрудники */
export function canManage(role: StaffRole): boolean {
  return role === "ADMIN" || role === "HALL_MANAGER";
}

/** Только администратор: очистка данных и учётки администраторов */
export function isSuperAdmin(role: StaffRole): boolean {
  return role === "ADMIN";
}

/**
 * Может ли сотрудник с ролью actor создать / изменить / удалить сотрудника с
 * ролью target (и назначить ему такую роль). Администраторов трогает только
 * администратор.
 */
export function canManageStaff(actor: StaffRole, target: StaffRole): boolean {
  if (!canManage(actor)) return false;
  return target !== "ADMIN" || actor === "ADMIN";
}

/** Роли, которые сотрудник может назначать */
export function assignableRoles(actor: StaffRole): StaffRole[] {
  return ROLE_ORDER.filter((r) => canManageStaff(actor, r));
}
