import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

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
  },
  // Не сообщаем в заголовках, на чём сделан сайт
  poweredByHeader: false,
  experimental: {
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
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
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
