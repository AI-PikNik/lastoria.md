"use server";

import { audit } from "@/lib/audit";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { pickLocalized } from "@/lib/i18n/translate";
import { prisma } from "@/lib/prisma";
import { accessOf, requireModule } from "@/lib/auth-guard";
import { ROLE_LABELS, canManageStaff, isSuperAdmin } from "@/lib/roles";
import { flattenZodError, userCreateSchema, userUpdateSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";
import {
  ACCESS_LABELS,
  CONFIGURABLE_ROLES,
  MODULES,
  SESSION_LABELS,
  builtinAccess,
  capLevel,
  isAccessLevel,
  isModuleKey,
  isSessionPolicy,
  moduleDef,
  type AccessOverrides,
  type ConfigurableRole,
} from "@/lib/permissions";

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
  const me = await requireModule("users", "EDIT");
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
  const me = await requireModule("users", "EDIT");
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
      // Новый пароль другому сотруднику — его прежние сеансы завершаются
      ...(d.password && id !== me.id ? { sessionsValidFrom: new Date() } : {}),
    },
  });
  await audit(me, { section: "users", action: "update", summary: `Изменён сотрудник ${d.name} (${d.email}): роль ${ROLE_LABELS[d.role].toLowerCase()}${d.isActive ? "" : ", отключён"}${d.password ? ", новый пароль" : ""}`, entityId: id });
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function deleteUser(id: string): Promise<ActionResult> {
  const me = await requireModule("users", "EDIT");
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
  const me = await requireModule("users", "EDIT");
  if (!isSuperAdmin(me.role)) return { ok: false, error: "Ответственного за склад назначает только администратор." };
  const target = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true, permissions: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  if (on && (await accessOf(target)).stock !== "EDIT") return { ok: false, error: "У сотрудника нет права «Изменение» на склад — сначала дайте его в правах." };
  await prisma.user.update({ where: { id }, data: { stockResponsible: on } });
  await audit(me, { section: "users", action: "update", summary: `${target.name}: ${on ? "назначен ответственным за склад" : "больше не ответственный за склад"}`, entityId: id });
  revalidatePath("/admin/users");
  revalidatePath("/admin/stock");
  return { ok: true };
}

/** Заведение сотрудника: подставляется в «Новый заказ», открывает его склад по умолчанию */
export async function setUserLocation(id: string, locationId: string): Promise<ActionResult> {
  const me = await requireModule("users", "EDIT");
  const target = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  if (!canManageStaff(me.role, target.role) && id !== me.id) return { ok: false, error: ONLY_ADMIN };
  const location = locationId ? await prisma.location.findUnique({ where: { id: locationId }, select: { id: true, name: true } }) : null;
  if (locationId && !location) return { ok: false, error: "Заведение не найдено — обновите страницу" };
  await prisma.user.update({ where: { id }, data: { locationId: location?.id ?? null } });
  const placeName = location ? (pickLocalized(location.name, "ru") || "без названия") : "не выбрано";
  await audit(me, { section: "users", action: "update", summary: `${target.name}: заведение — ${placeName}`, entityId: id });
  revalidatePath("/admin/users");
  return { ok: true };
}

const ONLY_SUPER = "Права и срок сеанса меняет только администратор.";

/** Только известные разделы и уровни, не выше возможного */
function cleanOverrides(raw: unknown): AccessOverrides {
  const out: AccessOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isModuleKey(key) && isAccessLevel(value)) out[key] = capLevel(key, value);
  }
  return out;
}

/**
 * Личные права сотрудника и срок его сеанса. Меняет только администратор:
 * иначе менеджер зала мог бы выдать права самому себе.
 */
export async function setUserAccess(id: string, raw: { sessionPolicy: string; permissions: unknown }): Promise<ActionResult> {
  const me = await requireModule("users", "EDIT");
  if (!isSuperAdmin(me.role)) return { ok: false, error: ONLY_SUPER };
  if (!isSessionPolicy(raw.sessionPolicy)) return { ok: false, error: "Неизвестный срок сеанса" };
  const target = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true, sessionPolicy: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  // У администратора всегда полный доступ — личные права не сохраняем
  const permissions = target.role === "ADMIN" ? {} : cleanOverrides(raw.permissions);
  await prisma.user.update({ where: { id }, data: { sessionPolicy: raw.sessionPolicy, permissions } });
  const listed = Object.entries(permissions)
    .map(([k, v]) => `${moduleDef(k as Parameters<typeof moduleDef>[0]).label.toLowerCase()} — ${ACCESS_LABELS[v].toLowerCase()}`)
    .join(", ");
  await audit(me, {
    section: "users",
    action: "access",
    summary: `${target.name}: сеанс — ${SESSION_LABELS[raw.sessionPolicy].toLowerCase()}; личные права: ${listed || "как у роли"}`,
    entityId: id,
  });
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Завершить все сеансы сотрудника: войти придётся заново на всех устройствах */
export async function endUserSessions(id: string): Promise<ActionResult> {
  const me = await requireModule("users", "EDIT");
  const target = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true } });
  if (!target) return { ok: false, error: "Пользователь не найден" };
  if (id !== me.id && !canManageStaff(me.role, target.role)) return { ok: false, error: ONLY_ADMIN };
  await prisma.user.update({ where: { id }, data: { sessionsValidFrom: new Date() } });
  await audit(me, { section: "users", action: "sessions", summary: `${target.name}: завершены все сеансы`, entityId: id });
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Права роли по разделам (только администратор). Совпадающие со встроенными не храним. */
export async function saveRolePermissions(role: string, raw: unknown): Promise<ActionResult> {
  const me = await requireModule("users", "EDIT");
  if (!isSuperAdmin(me.role)) return { ok: false, error: ONLY_SUPER };
  if (!(CONFIGURABLE_ROLES as string[]).includes(role)) return { ok: false, error: "Права администратора не настраиваются: у него всегда полный доступ." };
  const r = role as ConfigurableRole;
  const levels = cleanOverrides(raw);
  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { role: r } }),
    prisma.rolePermission.createMany({
      data: MODULES.filter((m) => levels[m.key] && levels[m.key] !== builtinAccess(r, m.key)).map((m) => ({ role: r, module: m.key, level: levels[m.key]! })),
    }),
  ]);
  await audit(me, {
    section: "users",
    action: "access",
    summary: `Права роли «${ROLE_LABELS[r]}»: ${MODULES.map((m) => `${m.label.toLowerCase()} — ${ACCESS_LABELS[levels[m.key] ?? builtinAccess(r, m.key)].toLowerCase()}`).join(", ")}`,
  });
  revalidatePath("/admin/users");
  revalidatePath("/admin", "layout");
  return { ok: true };
}
