/**
 * Права сотрудников по разделам админки: «скрыто», «просмотр», «изменение».
 *
 * Права берутся так: администратор — всегда полный доступ (чтобы нельзя было
 * запереть себя); остальным — личное исключение сотрудника, если задано, иначе
 * значение для его роли (меняет администратор в «Сотрудники → Права ролей»),
 * иначе встроенное значение ниже. Общий модуль без обращения к базе — им
 * пользуются и сервер, и интерфейс.
 */
import type { StaffRole } from "@/lib/roles";

export type AccessLevel = "NONE" | "VIEW" | "EDIT";
export const ACCESS_LEVELS: AccessLevel[] = ["NONE", "VIEW", "EDIT"];
export const ACCESS_LABELS: Record<AccessLevel, string> = { NONE: "Скрыто", VIEW: "Просмотр", EDIT: "Изменение" };

export interface ModuleDef {
  key: string;
  label: string;
  href: string;
  /** Наибольший возможный уровень: аналитику и журнал можно только смотреть */
  max: AccessLevel;
}

export const MODULES = [
  { key: "dashboard", label: "Дашборд", href: "/admin", max: "VIEW" },
  { key: "orders", label: "Заказы", href: "/admin/orders", max: "EDIT" },
  { key: "products", label: "Товары", href: "/admin/products", max: "EDIT" },
  { key: "stock", label: "Склад", href: "/admin/stock", max: "EDIT" },
  { key: "categories", label: "Группы товаров", href: "/admin/categories", max: "EDIT" },
  { key: "promos", label: "Промо и скидки", href: "/admin/promos", max: "EDIT" },
  { key: "links", label: "Ссылки и QR", href: "/admin/links", max: "EDIT" },
  { key: "delivery", label: "Доставка", href: "/admin/delivery", max: "EDIT" },
  { key: "pages", label: "Тексты страниц", href: "/admin/pages", max: "EDIT" },
  { key: "faq", label: "Вопросы и ответы", href: "/admin/faq", max: "EDIT" },
  { key: "locations", label: "Заведения", href: "/admin/locations", max: "EDIT" },
  { key: "translations", label: "Переводы", href: "/admin/translations", max: "EDIT" },
  { key: "analytics", label: "Аналитика", href: "/admin/analytics", max: "VIEW" },
  { key: "export", label: "Выгрузка в 1С", href: "/admin/export", max: "VIEW" },
  { key: "customers", label: "Клиенты", href: "/admin/customers", max: "EDIT" },
  { key: "media", label: "Медиатека", href: "/admin/media", max: "EDIT" },
  { key: "users", label: "Сотрудники", href: "/admin/users", max: "EDIT" },
  { key: "log", label: "Журнал действий", href: "/admin/log", max: "VIEW" },
  { key: "settings", label: "Настройки", href: "/admin/settings", max: "EDIT" },
  { key: "appearance", label: "Оформление", href: "/admin/appearance", max: "EDIT" },
] as const satisfies readonly ModuleDef[];

export type ModuleKey = (typeof MODULES)[number]["key"];
export type AccessMap = Record<ModuleKey, AccessLevel>;
/** Значения для ролей или личные исключения: только заданные разделы */
export type AccessOverrides = Partial<Record<ModuleKey, AccessLevel>>;
export type ConfigurableRole = Exclude<StaffRole, "ADMIN">;
export const CONFIGURABLE_ROLES: ConfigurableRole[] = ["HALL_MANAGER", "MANAGER"];

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function isModuleKey(value: unknown): value is ModuleKey {
  return typeof value === "string" && MODULES.some((m) => m.key === value);
}

export function isAccessLevel(value: unknown): value is AccessLevel {
  return value === "NONE" || value === "VIEW" || value === "EDIT";
}

export function moduleDef(key: ModuleKey): ModuleDef {
  return MODULES.find((m) => m.key === key)!;
}

/** Уровень не выше возможного для раздела */
export function capLevel(key: ModuleKey, level: AccessLevel): AccessLevel {
  const max = moduleDef(key).max;
  return RANK[level] > RANK[max] ? max : level;
}

export function atLeast(level: AccessLevel, needed: AccessLevel): boolean {
  return RANK[level] >= RANK[needed];
}

/**
 * Встроенные значения — так права работали до настройки: менеджер зала —
 * всё (кроме очистки данных), оператор — дашборд и заказы.
 */
export function builtinAccess(role: ConfigurableRole, key: ModuleKey): AccessLevel {
  if (role === "HALL_MANAGER") return moduleDef(key).max;
  if (key === "dashboard") return "VIEW";
  if (key === "orders") return "EDIT";
  return "NONE";
}

/** Права сотрудника по всем разделам */
export function resolveAccess(
  role: StaffRole,
  roleDefaults: Partial<Record<ConfigurableRole, AccessOverrides>> = {},
  personal: AccessOverrides = {}
): AccessMap {
  const map = {} as AccessMap;
  for (const m of MODULES) {
    if (role === "ADMIN") {
      map[m.key] = m.max;
      continue;
    }
    const level = personal[m.key] ?? roleDefaults[role]?.[m.key] ?? builtinAccess(role, m.key);
    map[m.key] = capLevel(m.key, level);
  }
  return map;
}

/** Из JSON в базе — только известные разделы и уровни */
export function parseOverrides(raw: unknown): AccessOverrides {
  const out: AccessOverrides = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isModuleKey(key) && isAccessLevel(value)) out[key] = capLevel(key, value);
  }
  return out;
}

/** Раздел по адресу страницы админки (самый длинный подходящий префикс) */
export function moduleForPath(pathname: string): ModuleKey | null {
  if (pathname === "/admin" || pathname === "/admin/") return "dashboard";
  let best: ModuleDef | null = null;
  for (const m of MODULES) {
    if (m.href === "/admin") continue;
    if ((pathname === m.href || pathname.startsWith(`${m.href}/`)) && (!best || m.href.length > best.href.length)) best = m;
  }
  return (best?.key as ModuleKey | undefined) ?? null;
}

/** Куда отправить сотрудника, если раздел ему недоступен: первый доступный раздел */
export function homeFor(access: AccessMap): string {
  const first = MODULES.find((m) => access[m.key] !== "NONE");
  return first?.href ?? "/admin/profile";
}

/* ---------- Время жизни сеанса ---------- */

export type SessionPolicy = "MIDNIGHT" | "H8" | "H12" | "D1" | "D7" | "D30" | "NEVER";
export const SESSION_POLICIES: SessionPolicy[] = ["MIDNIGHT", "H8", "H12", "D1", "D7", "D30", "NEVER"];
export const SESSION_LABELS: Record<SessionPolicy, string> = {
  MIDNIGHT: "До полуночи (00:00)",
  H8: "8 часов",
  H12: "12 часов",
  D1: "Сутки",
  D7: "7 дней",
  D30: "30 дней",
  NEVER: "Без ограничения",
};
const POLICY_MS: Record<Exclude<SessionPolicy, "MIDNIGHT" | "NEVER">, number> = {
  H8: 8 * 3600_000,
  H12: 12 * 3600_000,
  D1: 24 * 3600_000,
  D7: 7 * 86_400_000,
  D30: 30 * 86_400_000,
};

export function isSessionPolicy(value: unknown): value is SessionPolicy {
  return typeof value === "string" && (SESSION_POLICIES as string[]).includes(value);
}

/** Начало следующих суток по Кишинёву после момента входа */
export function nextChisinauMidnight(from: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Chisinau",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(from);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  // Сколько прошло с местной полуночи — столько же назад, плюс сутки (переход на летнее время ±1 час не важен)
  const sinceMidnight = ((get("hour") * 60 + get("minute")) * 60 + get("second")) * 1000 + from.getMilliseconds();
  const localMidnight = from.getTime() - sinceMidnight;
  const next = new Date(localMidnight + 86_400_000);
  // Поправка на смену летнего/зимнего времени: сверяем местный час
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Chisinau", hour: "2-digit", hourCycle: "h23" }).format(next)
  );
  if (hour === 23) return new Date(next.getTime() + 3600_000);
  if (hour === 1) return new Date(next.getTime() - 3600_000);
  return next;
}

/** Когда истекает сеанс, начатый в loginAt (null — без ограничения) */
export function sessionExpiresAt(policy: SessionPolicy, loginAt: Date): Date | null {
  if (policy === "NEVER") return null;
  if (policy === "MIDNIGHT") return nextChisinauMidnight(loginAt);
  return new Date(loginAt.getTime() + POLICY_MS[policy]);
}

/**
 * Действует ли сеанс. Сеанс без времени входа (выдан до версии 0.24) считается
 * истёкшим — один раз нужно войти заново. validFrom — «Завершить все сеансы».
 */
export function sessionValid(policy: SessionPolicy, loginAt: number | undefined, now: Date, validFrom?: Date | null): boolean {
  if (!loginAt || !Number.isFinite(loginAt)) return false;
  if (validFrom && loginAt < validFrom.getTime()) return false;
  const expires = sessionExpiresAt(policy, new Date(loginAt));
  return !expires || now < expires;
}

/** «В сети» — заходил в админку за последние 5 минут */
export const ONLINE_WINDOW_MS = 5 * 60_000;

/** Сотрудник «в сети»: заходил в админку за последние 5 минут */
export function isOnline(lastSeenAt: Date | null | undefined, now: Date = new Date()): boolean {
  return !!lastSeenAt && now.getTime() - lastSeenAt.getTime() < ONLINE_WINDOW_MS;
}
