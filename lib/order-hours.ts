/**
 * Часы приёма заказов на сайте (по времени Кишинёва). Заказы из админки
 * принимаются всегда — например, для мероприятий, которые заканчиваются позже.
 * Если расписание выключено — сайт принимает заказы круглосуточно (как раньше).
 * Окно может переходить через полночь: открытие 18:00, закрытие 02:00.
 */
export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export interface DayHours {
  closed: boolean;
  open: string;
  close: string;
}

export interface OrderHours {
  enabled: boolean;
  /** За сколько минут до закрытия сайт перестаёт принимать заказы */
  cutoffMinutes: number;
  days: Record<DayKey, DayHours>;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_DAY: DayHours = { closed: false, open: "10:00", close: "22:00" };

export function defaultOrderHours(): OrderHours {
  return { enabled: false, cutoffMinutes: 0, days: Object.fromEntries(DAY_KEYS.map((d) => [d, { ...DEFAULT_DAY }])) as Record<DayKey, DayHours> };
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME_RE.test(value);
}

/** Из JSON в базе — с проверкой каждого поля */
export function parseOrderHours(raw: unknown): OrderHours {
  const out = defaultOrderHours();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  out.enabled = r.enabled === true;
  const cutoff = Number(r.cutoffMinutes);
  out.cutoffMinutes = Number.isFinite(cutoff) ? Math.min(Math.max(Math.round(cutoff), 0), 180) : 0;
  const days = (r.days && typeof r.days === "object" ? r.days : {}) as Record<string, unknown>;
  for (const key of DAY_KEYS) {
    const d = (days[key] && typeof days[key] === "object" ? days[key] : {}) as Record<string, unknown>;
    out.days[key] = {
      closed: d.closed === true,
      open: isTime(d.open) ? d.open : DEFAULT_DAY.open,
      close: isTime(d.close) ? d.close : DEFAULT_DAY.close,
    };
  }
  return out;
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** День недели (0 = пн) и минуты от полуночи по Кишинёву */
export function chisinauClock(now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Chisinau", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Окно дня в минутах от его полуночи: [начало, конец); конец может быть > 1440 (после полуночи) */
function windowOf(d: DayHours, cutoff: number): [number, number] | null {
  if (d.closed) return null;
  const open = toMinutes(d.open);
  let close = toMinutes(d.close);
  if (close <= open) close += 1440;
  close -= cutoff;
  return close > open ? [open, close] : null;
}

export interface OrderingStatus {
  open: boolean;
  /** Когда снова начнётся приём: через сколько дней (0 — сегодня) и во сколько */
  next?: { inDays: number; day: DayKey; time: string };
  /** До скольки принимаются заказы сейчас */
  until?: string;
}

export function orderingStatus(hours: OrderHours, now: Date = new Date()): OrderingStatus {
  if (!hours.enabled) return { open: true };
  const { day, minutes } = chisinauClock(now);
  // Сегодняшнее окно и «хвост» вчерашнего после полуночи
  const today = windowOf(hours.days[DAY_KEYS[day]], hours.cutoffMinutes);
  if (today && minutes >= today[0] && minutes < today[1]) return { open: true, until: toTime(today[1]) };
  const yesterday = windowOf(hours.days[DAY_KEYS[(day + 6) % 7]], hours.cutoffMinutes);
  if (yesterday && yesterday[1] > 1440 && minutes < yesterday[1] - 1440) return { open: true, until: toTime(yesterday[1] - 1440) };
  for (let i = 0; i < 8; i++) {
    const key = DAY_KEYS[(day + i) % 7];
    const w = windowOf(hours.days[key], hours.cutoffMinutes);
    if (!w) continue;
    if (i === 0 && minutes >= w[0]) continue;
    return { open: false, next: { inDays: i, day: key, time: toTime(w[0]) } };
  }
  return { open: false };
}
