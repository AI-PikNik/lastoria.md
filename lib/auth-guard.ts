import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

import { canManage, isSuperAdmin, type StaffRole } from "@/lib/roles";
import { atLeast, homeFor, isSessionPolicy, parseOverrides, resolveAccess, sessionValid, type AccessLevel, type AccessMap, type ModuleKey } from "@/lib/permissions";
import { getRoleDefaults } from "@/lib/staff-access";

export { accessOf, getRoleDefaults } from "@/lib/staff-access";

export type { StaffRole };

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  /** Язык админки: ru / en */
  adminLocale: string;
  /** Права по разделам админки */
  access: AccessMap;
}

/** Последнее действие в админке — не чаще раза в минуту, чтобы не писать в базу на каждый запрос */
const SEEN_THROTTLE_MS = 60_000;

/**
 * Текущий сотрудник. Роль, активность, права и срок сеанса проверяются по
 * базе на каждом запросе — если пользователя удалили, отключили, сменили роль
 * или права, это действует сразу, без повторного входа.
 */
export const getStaffUser = cache(async (): Promise<StaffUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      adminLocale: true,
      permissions: true,
      sessionPolicy: true,
      sessionsValidFrom: true,
      lastSeenAt: true,
    },
  });
  if (!user || !user.isActive) return null;
  const now = new Date();
  const policy = isSessionPolicy(user.sessionPolicy) ? user.sessionPolicy : "D30";
  if (!sessionValid(policy, session.loginAt, now, user.sessionsValidFrom)) return null;
  if (!user.lastSeenAt || now.getTime() - user.lastSeenAt.getTime() > SEEN_THROTTLE_MS) {
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: now } }).catch(() => undefined);
  }
  const access = resolveAccess(user.role, user.role === "ADMIN" ? {} : await getRoleDefaults(), parseOverrides(user.permissions));
  return { id: user.id, email: user.email, name: user.name, role: user.role, adminLocale: user.adminLocale, access };
});

/** Любой сотрудник */
export async function requireStaff(): Promise<StaffUser> {
  const user = await getStaffUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** Есть ли у сотрудника нужный уровень доступа к разделу */
export function hasAccess(user: Pick<StaffUser, "access">, module: ModuleKey, level: AccessLevel = "VIEW"): boolean {
  return atLeast(user.access[module], level);
}

/**
 * Страница или действие раздела. Нет доступа — отправляем в первый доступный
 * раздел (в действиях это защита: кнопки в режиме просмотра и так выключены).
 */
export async function requireModule(module: ModuleKey, level: AccessLevel = "VIEW"): Promise<StaffUser> {
  const user = await requireStaff();
  if (!hasAccess(user, module, level)) {
    redirect(homeFor(user.access));
  }
  return user;
}

/** Хотя бы в одном из разделов нужный уровень (например, загрузка фото — товары, заведения, настройки) */
export async function requireAnyModule(modules: ModuleKey[], level: AccessLevel = "EDIT"): Promise<StaffUser> {
  const user = await requireStaff();
  if (!modules.some((m) => hasAccess(user, m, level))) redirect(homeFor(user.access));
  return user;
}

/** Управление сотрудниками по ролям (кто кого может менять): администратор или менеджер зала */
export async function requireAdmin(): Promise<StaffUser> {
  const user = await requireStaff();
  if (!canManage(user.role)) redirect(homeFor(user.access));
  return user;
}

/** Только администратор: очистка данных, права, учётки администраторов */
export async function requireSuperAdmin(): Promise<StaffUser> {
  const user = await requireStaff();
  if (!isSuperAdmin(user.role)) redirect(homeFor(user.access));
  return user;
}

/** Совместимость */
export const requireAdminSession = requireAdmin;
