/**
 * Модули оформления сайта (сезонные эффекты) — чистая логика без БД.
 * Сейчас: снежинки. Каждый модуль включается и выключается в админке и
 * действует только в заданный период (например, 1 декабря — 15 января).
 */
export type SnowIntensity = "light" | "normal" | "heavy";

export interface SnowConfig {
  enabled: boolean;
  /** Начало и конец периода в формате MM-DD (период может переходить через Новый год) */
  from: string;
  to: string;
  intensity: SnowIntensity;
  /** Показывать на телефонах (на слабых устройствах можно выключить) */
  mobile: boolean;
}

export interface EffectsConfig {
  snow: SnowConfig;
}

export const DEFAULT_EFFECTS: EffectsConfig = {
  snow: { enabled: false, from: "12-01", to: "01-15", intensity: "normal", mobile: true },
};

const MMDD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isMonthDay(value: unknown): value is string {
  return typeof value === "string" && MMDD.test(value);
}

/** Настройки из базы → полная конфигурация (неизвестное и битое — по умолчанию) */
export function parseEffects(raw: unknown): EffectsConfig {
  const snow = (raw && typeof raw === "object" ? (raw as { snow?: Partial<SnowConfig> }).snow : undefined) ?? {};
  const d = DEFAULT_EFFECTS.snow;
  return {
    snow: {
      enabled: typeof snow.enabled === "boolean" ? snow.enabled : d.enabled,
      from: isMonthDay(snow.from) ? snow.from : d.from,
      to: isMonthDay(snow.to) ? snow.to : d.to,
      intensity: snow.intensity === "light" || snow.intensity === "heavy" || snow.intensity === "normal" ? snow.intensity : d.intensity,
      mobile: typeof snow.mobile === "boolean" ? snow.mobile : d.mobile,
    },
  };
}

/** Сегодня (MM-DD) попадает в период from…to включительно; период может переходить через Новый год */
export function inSeason(today: string, from: string, to: string): boolean {
  return from <= to ? today >= from && today <= to : today >= from || today <= to;
}

/** Дата по Кишинёву в формате MM-DD */
export function chisinauMonthDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau", month: "2-digit", day: "2-digit" }).format(now);
}

/** Сколько снежинок рисовать: зависит от интенсивности и ширины экрана */
export function snowflakeCount(intensity: SnowIntensity, width: number): number {
  const base = intensity === "light" ? 25 : intensity === "heavy" ? 90 : 50;
  return Math.round(base * Math.min(Math.max(width / 1280, 0.45), 1.5));
}
