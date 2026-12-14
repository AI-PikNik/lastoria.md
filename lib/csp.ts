/**
 * Content-Security-Policy сайта и админки — какие источники браузеру разрешено
 * загружать. Задаётся заголовком в next.config.ts.
 *
 * Почему без nonce: nonce требует отрисовывать каждую страницу заново на каждый
 * запрос (документация Next.js, «Content Security Policy → Nonces»), а сайт
 * отдаёт страницы из кэша (ISR) — это его скорость. Поэтому встроенные скрипты
 * Next.js разрешены ('unsafe-inline'), а внешние — только со своего домена и
 * Google Analytics. Этого достаточно, чтобы чужой скрипт с другого сервера не
 * загрузился и данные нельзя было отправить на сторонний адрес (connect-src).
 *
 * Google Analytics 4 — по справке Google «Use Tag Manager with a Content
 * Security Policy» (developers.google.com/tag-platform/security/guides/csp):
 * скрипт с googletagmanager.com; картинки-пиксели и отправка данных — на
 * домены Google Analytics, googletagmanager.com, google.com / google.<страна>
 * и *.g.doubleclick.net (Google signals), для connect-src ещё
 * pagead2.googlesyndication.com. Страна сайта — Молдова (google.md).
 */
const GA_SCRIPT = "https://www.googletagmanager.com";
const GA_HOSTS = [
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.googletagmanager.com",
  "https://*.g.doubleclick.net",
  "https://*.google.com",
  "https://*.google.md",
];
const GA_CONNECT_ONLY = ["https://pagead2.googlesyndication.com"];

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

export interface CspOptions {
  /** Режим разработки: next dev использует eval для горячей перезагрузки */
  dev?: boolean;
  /** Адрес сайта (NEXT_PUBLIC_SITE_URL): при https браузер поднимает http-ссылки до https */
  siteUrl?: string;
  /** Хранилище фото (S3_PUBLIC_URL) — если фото отдаются не с сайта */
  mediaUrl?: string;
}

export function buildCsp({ dev = false, siteUrl, mediaUrl }: CspOptions = {}): string {
  const media = originOf(mediaUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", GA_SCRIPT, ...(dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...GA_HOSTS, ...(media ? [media] : [])]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", ...GA_HOSTS, ...GA_CONNECT_ONLY, ...(dev ? ["ws:"] : [])]],
    // Печать чека в админке — страница чека во встроенном окне своего сайта
    ["frame-src", ["'self'"]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["media-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'self'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!dev && siteUrl?.startsWith("https://")) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
