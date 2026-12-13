"use client";

import * as React from "react";
import { createAdminT, type AdminLocale, type AdminT } from "@/lib/admin-i18n/core";

const Ctx = React.createContext<{ locale: AdminLocale; t: AdminT }>({
  locale: "ru",
  t: createAdminT("ru", null),
});

/** Перевод для кода вне компонентов (печать чека и т. п.): текущий язык админки */
let activeT: AdminT = createAdminT("ru", null);
export function adminT(): AdminT {
  return activeT;
}

/** Язык админки для клиентских компонентов (словарь передаёт серверный лейаут) */
export function AdminI18nProvider({
  locale,
  dictionary,
  children,
}: {
  locale: AdminLocale;
  dictionary: Record<string, string> | null;
  children: React.ReactNode;
}) {
  const value = React.useMemo(() => ({ locale, t: createAdminT(locale, dictionary) }), [locale, dictionary]);
  React.useEffect(() => {
    activeT = value.t;
  }, [value]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdminT(): AdminT {
  return React.useContext(Ctx).t;
}

export function useAdminLocale(): AdminLocale {
  return React.useContext(Ctx).locale;
}
