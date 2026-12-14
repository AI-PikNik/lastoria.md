import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { buildCsp } from "./lib/csp";

function siteHost(): string | undefined {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").host;
  } catch {
    return undefined;
  }
}

/** Короткий хеш коммита для строки «Версия» в админке; без git — пусто */
function gitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_COMMIT: gitCommit(),
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  images: {
    // SVG через оптимизатор картинок не пропускаем (были уязвимости вплоть до
    // выполнения кода на сервере): components/ui/safe-image.tsx отдаёт SVG как есть
    dangerouslyAllowSVG: false,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: [],
    // AVIF на 30–50 % легче WebP: быстрее грузится главная картинка на телефоне (LCP).
    // Браузеры без AVIF получают WebP. Сжатие — один раз, дальше из кэша .next/cache/images
    formats: ["image/avif", "image/webp"],
    // 60 — для большой картинки первого экрана (в AVIF разница не видна, файл ~на треть легче)
    qualities: [60, 75],
    // 1600 — планшет с плотным экраном (≈800 px × 2) не тянет картинку 1920
    deviceSizes: [640, 750, 828, 1080, 1200, 1600, 1920, 2048, 3840],
  },
  // Не сообщаем в заголовках, на чём сделан сайт
  poweredByHeader: false,
  experimental: {
    // CSS встраивается в HTML: без отдельного запроса, блокирующего отрисовку
    // (PageSpeed «Запросы, блокирующие отрисовку»). Большинство посетителей сайта —
    // новые (реклама, QR-коды), им это быстрее; CSS — около 16 КБ в сжатом виде
    inlineCss: true,
    // 404 для адресов вне языковых разделов (app/global-not-found.tsx)
    globalNotFound: true,
    serverActions: {
      // Загрузка фото товара, логотипа, favicon — поднимаем лимит тела запроса.
      bodySizeLimit: "20mb",
      // За обратным прокси (Nginx в aaPanel) добавляем публичный домен сайта
      // в доверенные источники Server Actions на случай, если прокси не
      // прокидывает x-forwarded-host — см. README, раздел про aaPanel.
      allowedOrigins: siteHost() ? [siteHost()!] : undefined,
    },
  },
  async headers() {
    return [
      {
        // Заголовки безопасности для всех страниц
        source: "/:path*",
        headers: [
          // Только HTTPS на год вперёд (браузеры учитывают заголовок лишь при HTTPS)
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Сайт нельзя встроить в чужую страницу (защита от кликджекинга)
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          {
            // Откуда можно загружать скрипты, картинки, шрифты и куда отправлять данные:
            // свой сайт и Google Analytics (lib/csp.ts)
            key: "Content-Security-Policy",
            value: buildCsp({
              dev: process.env.NODE_ENV === "development",
              siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
              mediaUrl: process.env.S3_PUBLIC_URL,
            }),
          },
        ],
      },
      {
        // Отключаем буферизацию ответов на стороне Nginx, чтобы стриминг
        // App Router (Suspense/loading.tsx) работал за обратным прокси.
        source: "/:path*{/}?",
        headers: [{ key: "X-Accel-Buffering", value: "no" }],
      },
      {
        // Шрифты и другие файлы сборки — не страницы: Google их сканирует (нужны для
        // отрисовки), но в отчётах Search Console «Просканирована, не проиндексирована»
        // им не место
        source: "/_next/static/media/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        // Админка: не индексируется и не попадает в общий кэш прокси/браузера
        // (данные клиентов), поиск не показывает даже адрес страницы входа
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        // Загруженные файлы (в т.ч. SVG-логотип) не могут выполнять скрипты
        source: "/uploads/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox" },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

export default withNextIntl(nextConfig);
