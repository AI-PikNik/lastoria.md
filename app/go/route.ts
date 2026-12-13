import type { NextRequest } from "next/server";
import { getSiteUrl } from "@/lib/site-url";
import { linkRedirectPath, pickLinkLocale } from "@/lib/promo-link";

/** /go без имени ссылки (обрезанный QR, ручной ввод) — на главную на языке посетителя, а не «404» */
export function GET(request: NextRequest) {
  const locale = pickLinkLocale({
    cookie: request.cookies.get("NEXT_LOCALE")?.value,
    acceptLanguage: request.headers.get("accept-language"),
  });
  const path = linkRedirectPath({ target: "HOME", locale, utmSource: "", utmMedium: "", utmCampaign: "" });
  return new Response(null, {
    status: 302,
    headers: { Location: `${getSiteUrl()}${path}`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}
