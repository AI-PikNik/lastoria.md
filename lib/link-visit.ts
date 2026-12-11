/**
 * Уникальный переход по рекламной ссылке — чистая логика без БД:
 * ID клика площадки, площадка, устройство. Используется в /go и тестах.
 */
import { createHash } from "node:crypto";

/** Cookie с ID перехода: связывает заказ с переходом (30 дней, только для сервера) */
export const VISIT_COOKIE = "ls_visit";
export const VISIT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/**
 * Параметры, в которые площадки кладут уникальный ID клика: Facebook и
 * Instagram — fbclid, Google — gclid/gbraid/wbraid, TikTok — ttclid,
 * Microsoft — msclkid, X — twclid, Яндекс — yclid.
 */
const CLICK_ID_PARAMS: [param: string, platform: string][] = [
  ["fbclid", "facebook"],
  ["gclid", "google"],
  ["gbraid", "google"],
  ["wbraid", "google"],
  ["ttclid", "tiktok"],
  ["msclkid", "bing"],
  ["twclid", "x"],
  ["yclid", "yandex"],
];

export interface ClickId {
  param: string;
  platform: string;
  /** SHA-256 от «параметр:значение» — сам ID не храним */
  key: string;
}

export function extractClickId(params: URLSearchParams): ClickId | null {
  for (const [param, platform] of CLICK_ID_PARAMS) {
    const value = params.get(param)?.trim();
    if (value && value.length >= 8 && value.length <= 500) {
      return { param, platform, key: createHash("sha256").update(`${param}:${value}`).digest("hex") };
    }
  }
  return null;
}

export const PLATFORM_LABELS: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  messenger: "Messenger",
  telegram: "Telegram",
  viber: "Viber",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  google: "Google",
  youtube: "YouTube",
  bing: "Bing",
  x: "X (Twitter)",
  yandex: "Яндекс",
  vk: "ВКонтакте",
  ok: "Одноклассники",
  linkedin: "LinkedIn",
  qr: "QR-код",
  direct: "Прямой переход",
  other: "Другой сайт",
};

const UA_RULES: [RegExp, string][] = [
  [/Instagram/i, "instagram"],
  [/MessengerForiOS|\bOrca\b|FB_IAB\/MESSENGER/i, "messenger"],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i, "facebook"],
  [/musical_ly|TikTok|BytedanceWebview|trill/i, "tiktok"],
  [/Telegram/i, "telegram"],
  [/Viber/i, "viber"],
  [/WhatsApp/i, "whatsapp"],
  [/OKApp|OdnoklassnikiApp/i, "ok"],
  [/VKAndroidApp|VKClient/i, "vk"],
  [/LinkedInApp/i, "linkedin"],
];

const REFERRER_RULES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$/, "telegram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "x"],
  [/(^|\.)(vk\.com|vk\.ru)$/, "vk"],
  [/(^|\.)ok\.ru$/, "ok"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)viber\.com$/, "viber"],
  [/(^|\.)whatsapp\.com$/, "whatsapp"],
];

/** Площадка по метке utm_source ссылки (если по браузеру и источнику понять нельзя) */
function platformFromSource(source: string): string | null {
  const s = source.toLowerCase();
  if (s.includes("insta") || s === "ig") return "instagram";
  if (s.includes("facebook") || s === "fb" || s === "meta") return "facebook";
  if (s.includes("telegram") || s === "tg") return "telegram";
  if (s.includes("tiktok")) return "tiktok";
  if (s.includes("viber")) return "viber";
  if (s.includes("whatsapp")) return "whatsapp";
  if (s.includes("google")) return "google";
  if (s === "qr") return "qr";
  return null;
}

/**
 * Площадка перехода: встроенный браузер приложения (Instagram, Facebook,
 * TikTok…) → ID клика в адресе → сайт, с которого пришли → метка ссылки.
 * Telegram и WhatsApp открывают ссылки во внешнем браузере без метки —
 * для них площадку даёт utm_source ссылки (отдельная ссылка на площадку).
 */
export function detectPlatform(input: {
  userAgent?: string | null;
  referrer?: string | null;
  clickPlatform?: string | null;
  utmSource?: string | null;
}): string {
  const ua = input.userAgent ?? "";
  for (const [re, platform] of UA_RULES) if (re.test(ua)) return platform;
  // fbclid ставят и Facebook, и Instagram: встроенный браузер Instagram уже распознан выше
  if (input.clickPlatform) return input.clickPlatform;
  if (input.referrer) {
    try {
      const host = new URL(input.referrer).hostname.toLowerCase().replace(/^www\.|^m\.|^l\.|^lm\./, "");
      for (const [re, platform] of REFERRER_RULES) if (re.test(host)) return platform;
      return "other";
    } catch {
      // некорректный Referer — игнорируем
    }
  }
  return platformFromSource(input.utmSource ?? "") ?? "direct";
}

export function detectDevice(userAgent?: string | null): { device: "mobile" | "tablet" | "desktop"; os: string } {
  const ua = userAgent ?? "";
  const os = /Android/i.test(ua)
    ? "android"
    : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))
      ? "ios"
      : /Windows/i.test(ua)
        ? "windows"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "macos"
          : /Linux|CrOS/i.test(ua)
            ? "linux"
            : "other";
  const tablet = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const mobile = !tablet && /Mobile|iPhone|iPod|Android/i.test(ua);
  return { device: tablet ? "tablet" : mobile ? "mobile" : "desktop", os };
}

export const DEVICE_LABELS: Record<string, string> = { mobile: "Телефон", tablet: "Планшет", desktop: "Компьютер" };
export const OS_LABELS: Record<string, string> = {
  android: "Android",
  ios: "iOS",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  other: "Другое",
};

/** Название страны по-русски: «MD» → «Молдова» */
export function countryName(code: string | null | undefined): string {
  if (!code) return "Не определена";
  try {
    return new Intl.DisplayNames(["ru"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Флаг страны эмодзи: «MD» → 🇲🇩 */
export function countryFlag(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "🏳";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
