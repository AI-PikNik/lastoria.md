import "server-only";

import { cookies } from "next/headers";
import { getStaffUser } from "@/lib/auth-guard";
import { ADMIN_LOCALE_COOKIE, createAdminT, isAdminLocale, type AdminLocale, type AdminT } from "./core";
import { EN } from "./en";

/** Язык админки текущего сотрудника (до входа — из cookie) */
export async function getAdminLocale(): Promise<AdminLocale> {
  const user = await getStaffUser();
  if (user && isAdminLocale(user.adminLocale)) return user.adminLocale;
  const cookie = (await cookies()).get(ADMIN_LOCALE_COOKIE)?.value;
  return isAdminLocale(cookie) ? cookie : "ru";
}

export async function getAdminT(): Promise<AdminT> {
  const locale = await getAdminLocale();
  return createAdminT(locale, locale === "en" ? EN : null);
}

/** Словарь для клиента: только при английском, русскому он не нужен */
export function adminDictionary(locale: AdminLocale): Record<string, string> | null {
  return locale === "en" ? EN : null;
}
