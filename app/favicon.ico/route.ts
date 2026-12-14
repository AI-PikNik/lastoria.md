import { faviconIco } from "@/lib/favicon";

/** /favicon.ico — 16, 32 и 48 px в одном файле (его напрямую запрашивают Windows, старые браузеры, мессенджеры) */
export async function GET() {
  const body = await faviconIco();
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/x-icon",
      // Адрес постоянный — кэш на сутки, чтобы новая иконка появилась без долгого ожидания
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
