/**
 * Язык админки (русский / английский). Подход «исходная строка — ключ»:
 * в коде пишется русский текст `t("Новый заказ")`, английский берётся из
 * словаря en.ts. Нет перевода — показывается русский текст (ничего не
 * ломается), а тест tests/admin-i18n.test.ts напоминает дописать словарь.
 * Подстановки: t("Заказ №{number}", { number }).
 */
export const ADMIN_LOCALES = ["ru", "en"] as const;
export type AdminLocale = (typeof ADMIN_LOCALES)[number];
export const ADMIN_LOCALE_COOKIE = "admin_locale";

export function isAdminLocale(value: unknown): value is AdminLocale {
  return value === "ru" || value === "en";
}

export type TranslateValues = Record<string, string | number | null | undefined>;
export type AdminT = (text: string, values?: TranslateValues) => string;

function interpolate(text: string, values?: TranslateValues): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (values[key] == null ? match : String(values[key])));
}

export function createAdminT(locale: AdminLocale, dictionary: Record<string, string> | null): AdminT {
  return (text, values) => interpolate(locale === "en" && dictionary?.[text] ? dictionary[text] : text, values);
}
