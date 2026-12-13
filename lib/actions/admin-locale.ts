"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getStaffUser } from "@/lib/auth-guard";
import { ADMIN_LOCALE_COOKIE, isAdminLocale } from "@/lib/admin-i18n/core";
import type { ActionResult } from "@/lib/action-result";

/** Язык админки: сохраняется у сотрудника (на всех его устройствах) и в cookie (для страницы входа) */
export async function setAdminLocale(locale: string): Promise<ActionResult> {
  if (!isAdminLocale(locale)) return { ok: false, error: "Неизвестный язык" };
  (await cookies()).set(ADMIN_LOCALE_COOKIE, locale, { path: "/admin", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  const user = await getStaffUser();
  if (user) await prisma.user.update({ where: { id: user.id }, data: { adminLocale: locale } });
  revalidatePath("/admin", "layout");
  return { ok: true };
}
