/** Встроенное руководство: якоря как на GitHub и раздел руководства для каждой страницы админки */
import type { AdminLocale } from "@/lib/admin-i18n/core";

/** Якорь заголовка как на GitHub: «1.1. Вход и роли» → «11-вход-и-роли» */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\- _]/gu, "")
    .replace(/ /g, "-");
}

/** Раздел руководства для текущей страницы админки (кнопка «?») */
const SECTIONS: [prefix: string, ru: string, en: string][] = [
  ["/admin/orders/new", "23-новый-заказ-по-телефону-или-в-зале", "23-new-order-by-phone-or-in-the-restaurant"],
  ["/admin/orders", "2-заказы", "2-orders"],
  ["/admin/customers", "26-клиенты", "26-customers"],
  ["/admin/products", "31-товары", "31-products"],
  ["/admin/categories", "32-группы-товаров", "32-product-groups"],
  ["/admin/media", "33-медиатека", "33-media-library"],
  ["/admin/stock", "4-склад", "4-stock"],
  ["/admin/promos", "5-промо-и-скидки", "5-promotions-and-discounts"],
  ["/admin/links", "6-ссылки-и-qr-коды", "6-links-and-qr-codes"],
  ["/admin/delivery", "7-доставка", "7-delivery"],
  ["/admin/pages", "8-тексты-сайта-и-переводы", "8-site-texts-and-translations"],
  ["/admin/faq", "8-тексты-сайта-и-переводы", "8-site-texts-and-translations"],
  ["/admin/locations", "8-тексты-сайта-и-переводы", "8-site-texts-and-translations"],
  ["/admin/translations", "8-тексты-сайта-и-переводы", "8-site-texts-and-translations"],
  ["/admin/settings", "9-настройки", "9-settings"],
  ["/admin/appearance", "91-оформление-сайта", "91-site-appearance"],
  ["/admin/analytics", "10-аналитика-продаж", "10-sales-analytics"],
  ["/admin/export", "11-выгрузка-в-1с", "11-export-to-1c"],
  ["/admin/log", "12-журнал-действий", "12-activity-log"],
  ["/admin/users", "13-сотрудники-и-очистка-данных", "13-staff-and-data-cleanup"],
  ["/admin/data", "13-сотрудники-и-очистка-данных", "13-staff-and-data-cleanup"],
  ["/admin/profile", "14-личные-уведомления", "14-personal-notifications"],
];

export function guideAnchorFor(pathname: string, locale: AdminLocale): string {
  if (pathname === "/admin") return locale === "en" ? "21-dashboard" : "21-дашборд";
  const hit = SECTIONS.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}?`));
  return hit ? (locale === "en" ? hit[2] : hit[1]) : "";
}
