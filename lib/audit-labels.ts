/** Подписи и ссылки журнала действий — без обращения к базе (используются и в тестах) */

export const AUDIT_SECTIONS = {
  orders: "Заказы",
  products: "Товары",
  categories: "Группы товаров",
  promos: "Промо и скидки",
  links: "Ссылки и QR",
  export: "Выгрузка в 1С",
  stock: "Склад",
  delivery: "Доставка",
  content: "Тексты, FAQ, заведения",
  settings: "Настройки",
  translations: "Переводы",
  users: "Сотрудники",
  customers: "Клиенты",
  media: "Медиатека",
  auth: "Входы в админку",
} as const;

export type AuditSectionKey = keyof typeof AUDIT_SECTIONS;

export function isAuditSection(value: unknown): value is AuditSectionKey {
  return typeof value === "string" && Object.hasOwn(AUDIT_SECTIONS, value);
}

/** Ссылка на объект записи (если он ещё существует — страница сама покажет 404) */
export function auditLink(section: string, action: string, entityId: string | null): string | null {
  if (!entityId || action === "delete") return null;
  switch (section) {
    case "orders":
      return `/admin/orders/${entityId}`;
    case "products":
      return `/admin/products/${entityId}`;
    case "stock":
      return action === "recipe" ? `/admin/products/${entityId}#recipe` : `/admin/stock?tab=journal&item=${entityId}`;
    case "categories":
      return "/admin/categories";
    case "promos":
      return `/admin/promos/${entityId}`;
    case "links":
      return `/admin/links/${entityId}`;
    case "users":
    case "auth":
      return "/admin/users";
    default:
      return null;
  }
}

/** Начало дня YYYY-MM-DD по времени Кишинёва (сервер может жить в UTC) */
export function chisinauDayStart(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const noon = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(noon.getTime())) return null;
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Chisinau", timeZoneName: "longOffset" })
      .formatToParts(noon)
      .find((p) => p.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return new Date(`${day}T00:00:00${offset}`);
}
