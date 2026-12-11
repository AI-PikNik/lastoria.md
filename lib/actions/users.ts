"use server";

import { audit } from "@/lib/audit";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { ROLE_LABELS, canManage, canManageStaff, isSuperAdmin } from "@/lib/roles";
import { flattenZodError, userCreateSchema, userUpdateSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";

async function emailTaken(email: string, exceptId?: string) {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
  return !!user;
}

const ONLY_ADMIN = "Учётки администраторов создаёт и меняет только администратор.";

/** Нельзя оставить сайт без активного администратора */
async function otherActiveAdmins(exceptId: string) {
  return prisma.user.count({ where: { role: "ADMIN", isActive: true, NOT: { id: exceptId } } });
}

export async function createUser(raw: unknown): Promise<ActionResult> {
  const me = await requireAdmin();
  const parsed = userCreateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  if (!canManageStaff(me.role, parsed.data.role)) return { ok: false, error: ONLY_ADMIN };
  if (await emailTaken(parsed.data.email)) return { ok: false, fieldErrors: { email: "Такой email уже есть" } };

  await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      passwordHash: await bcrypt.hash(parsed.data.password, 10),
    },
  });
  await audit(me, { section: "users", action: "create", summary: `Добавлен сотрудник ${parsed.data.name} (${parsed.data.email}), роль: ${ROLE_LABELS[parsed.data.role].toLowerCase()}` });
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateUser(id: string, raw: unknown): Promise<ActionResult> {
  const me = await requireAdmin();
  const parsed = userUpdateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const d = parsed.data;
  if (await emailTaken(d.email, id)) return { ok: false, fieldErrors: { email: "Такой email уже есть" } };

  const target = await prisma.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  // Менеджер зала не трогает администраторов и не назначает роль администратора
  if (!canManageStaff(me.role, target.role) || !canManageStaff(me.role, d.role)) return { ok: false, error: ONLY_ADMIN };
  if (id === me.id && (d.role !== me.role || !d.isActive)) {
    return { ok: false, error: "Нельзя отключить себя или сменить себе роль." };
  }
  const losesAdmin = d.role !== "ADMIN" || !d.isActive;
  if (losesAdmin && target.role === "ADMIN" && target.isActive && (await otherActiveAdmins(id)) === 0) {
    return { ok: false, error: "Это последний активный администратор — сначала назначьте другого." };
  }

  await prisma.user.update({
    where: { id },
    data: {
      name: d.name,
      email: d.email,
      role: d.role,
      isActive: d.isActive,
      ...(d.password ? { passwordHash: await bcrypt.hash(d.password, 10) } : {}),
    },
  });
  await audit(me, { section: "users", action: "update", summary: `Изменён сотрудник ${d.name} (${d.email}): роль ${ROLE_LABELS[d.role].toLowerCase()}${d.isActive ? "" : ", отключён"}${d.password ? ", новый пароль" : ""}`, entityId: id });
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function deleteUser(id: string): Promise<ActionResult> {
  const me = await requireAdmin();
  if (id === me.id) return { ok: false, error: "Нельзя удалить самого себя." };
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  if (!canManageStaff(me.role, target.role)) return { ok: false, error: ONLY_ADMIN };
  if (target.role === "ADMIN" && target.isActive && (await otherActiveAdmins(id)) === 0) {
    return { ok: false, error: "Это последний активный администратор." };
  }
  await audit(me, { section: "users", action: "delete", summary: `Удалён сотрудник ${target.name} (${target.email})`, entityId: id });
  await prisma.user.delete({ where: { id } });
  revalidatePath("/admin/users");
  return { ok: true };
}

/**
 * Ответственный за складской учёт: проводит списания и инвентаризацию сам и
 * подтверждает заявки остальных. Назначает только администратор; роль должна
 * иметь доступ к складу (администратор или менеджер зала).
 */
export async function setStockResponsible(id: string, on: boolean): Promise<ActionResult> {
  const me = await requireAdmin();
  if (!isSuperAdmin(me.role)) return { ok: false, error: "Ответственного за склад назначает только администратор." };
  const target = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  if (on && !canManage(target.role)) return { ok: false, error: "Оператору склад недоступен — назначьте администратора или менеджера зала." };
  await prisma.user.update({ where: { id }, data: { stockResponsible: on } });
  await audit(me, { section: "users", action: "update", summary: `${target.name}: ${on ? "назначен ответственным за склад" : "больше не ответственный за склад"}`, entityId: id });
  revalidatePath("/admin/users");
  revalidatePath("/admin/stock");
  return { ok: true };
}
