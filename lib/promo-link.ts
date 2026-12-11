/**
 * Рекламные ссылки и QR-коды (/go/<slug>) — чистая логика без БД:
 * выбор языка, отсев ботов, адрес перехода. Используется в обработчике и тестах.
 */
import { DEFAULT_LOCALE, LOCALES, type AppLocale } from "@/lib/i18n/locales";

export type LinkTargetValue = "HOME" | "MENU" | "CATEGORY" | "PRODUCT";

export const LINK_TARGET_LABELS: Record<LinkTargetValue, string> = {
  HOME: "Главная",
  MENU: "Меню",
  CATEGORY: "Группа товаров",
  PRODUCT: "Товар",
};

/** Короткое имя ссылки: латиница в нижнем регистре, цифры, дефис */
export const LINK_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

const LOCAL_LANGUAGES: readonly AppLocale[] = ["ro", "ru"];

function isAppLocale(value: string): value is AppLocale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Языки из Accept-Language по убыванию веса: «ru-RU,ru;q=0.9,en;q=0.8» → ["ru","ru","en"] */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(",")
    .slice(0, 20)
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      // «mo» — устаревший код молдавского, это румынский
      const lang = tag.trim().toLowerCase().split("-")[0].replace(/^mo$/, "ro");
      return { lang, weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter((x) => x.lang && x.lang !== "*" && x.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .map((x) => x.lang);
}

/**
 * Язык посетителя:
 * 1) язык, жёстко заданный в ссылке (например, реклама на русском);
 * 2) язык, который посетитель уже выбирал на сайте (cookie NEXT_LOCALE);
 * 3) язык браузера. Местные языки (ro, ru) важнее английского: у многих в
 *    Молдове телефон на английском, но русский/румынский тоже в списке;
 * 4) иначе румынский.
 */
export function pickLinkLocale(options: {
  forced?: string | null;
  cookie?: string | null;
  acceptLanguage?: string | null;
}): AppLocale {
  if (options.forced && isAppLocale(options.forced)) return options.forced;
  if (options.cookie && isAppLocale(options.cookie)) return options.cookie;
  const langs = parseAcceptLanguage(options.acceptLanguage).filter(isAppLocale);
  return langs.find((l) => LOCAL_LANGUAGES.includes(l)) ?? langs[0] ?? DEFAULT_LOCALE;
}

/**
 * Боты и превью ссылок (соцсети, мессенджеры, проверки) — переход им отдаём,
 * но в счётчик не записываем: Facebook и Telegram открывают ссылку сами, как
 * только её публикуют.
 */
const BOT_RE =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|viber|skype|slack|discord|embedly|pinterest|vkshare|headless|lighthouse|curl|wget|python|httpclient|okhttp|go-http|java\/|axios|node-fetch|scanner|monitor/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua || BOT_RE.test(ua);
}

export interface LinkRedirectInput {
  target: LinkTargetValue;
  /** slug группы или товара, если цель — группа/товар и она доступна */
  targetSlug?: string | null;
  locale: AppLocale;
  promoCode?: string | null;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

/** Путь и параметры перехода: /ru/menu/group/pizza?promo=…&utm_source=… */
export function linkRedirectPath(input: LinkRedirectInput): string {
  const prefix = input.locale === DEFAULT_LOCALE ? "" : `/${input.locale}`;
  let path: string;
  switch (input.target) {
    case "HOME":
      path = "";
      break;
    case "CATEGORY":
      path = input.targetSlug ? `/menu/group/${encodeURIComponent(input.targetSlug)}` : "/menu";
      break;
    case "PRODUCT":
      path = input.targetSlug ? `/menu/${encodeURIComponent(input.targetSlug)}` : "/menu";
      break;
    default:
      path = "/menu";
  }
  const params = new URLSearchParams();
  if (input.promoCode) params.set("promo", input.promoCode);
  if (input.utmSource) params.set("utm_source", input.utmSource);
  if (input.utmMedium) params.set("utm_medium", input.utmMedium);
  if (input.utmCampaign) params.set("utm_campaign", input.utmCampaign);
  const query = params.toString();
  const base = `${prefix}${path}` || "/";
  return query ? `${base}?${query}` : base;
}

/** Сегодняшняя дата по Кишинёву (YYYY-MM-DD) — переходы считаются по местным суткам */
export function chisinauToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau" }).format(now);
}
