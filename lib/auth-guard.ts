import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

import { canManage, isSuperAdmin, type StaffRole } from "@/lib/roles";

export type { StaffRole };

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  /** Язык админки: ru / en */
  adminLocale: string;
}

/**
 * Текущий сотрудник. Роль и активность проверяются по базе на каждом
 * запросе — если пользователя удалили, отключили или сменили роль,
 * это действует сразу, без повторного входа.
 */
export const getStaffUser = cache(async (): Promise<StaffUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, role: true, isActive: true, adminLocale: true },
  });
  if (!user || !user.isActive) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role, adminLocale: user.adminLocale };
});

/** Любой сотрудник (дашборд, заказы, склад) */
export async function requireStaff(): Promise<StaffUser> {
  const user = await getStaffUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** Управление: администратор или менеджер зала. Оператора отправляем к заказам. */
export async function requireAdmin(): Promise<StaffUser> {
  const user = await requireStaff();
  if (!canManage(user.role)) redirect("/admin/orders");
  return user;
}

/** Только администратор: очистка данных, учётки администраторов */
export async function requireSuperAdmin(): Promise<StaffUser> {
  const user = await requireStaff();
  if (!isSuperAdmin(user.role)) redirect(canManage(user.role) ? "/admin" : "/admin/orders");
  return user;
}

/** Совместимость: server actions каталога/настроек — администратор или менеджер зала */
export const requireAdminSession = requireAdmin;
