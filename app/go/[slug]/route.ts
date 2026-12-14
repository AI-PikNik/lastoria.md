import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSiteUrl } from "@/lib/site-url";
import { getStockHiddenProductIds } from "@/lib/site-availability";
import { chisinauToday, isBotUserAgent, linkRedirectPath, pickLinkLocale } from "@/lib/promo-link";
import { detectDevice, detectPlatform, extractClickId, VISIT_COOKIE, VISIT_COOKIE_MAX_AGE } from "@/lib/link-visit";
import { recordVisit } from "@/lib/link-visits";
import { countryByIp } from "@/lib/geoip";
import { clientIpFrom } from "@/lib/client-ip";
import { recordLinkMiss } from "@/lib/link-misses";

/**
 * Рекламная ссылка / QR-код: /go/<slug>.
 * Определяет язык посетителя, считает переход и ведёт на нужную страницу с
 * промокодом акции и UTM-метками. Ответ 302 без кэша: куда ведёт ссылка,
 * можно менять в админке, не перепечатывая QR-код.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/go/[slug]">) {
  const slug = (await ctx.params).slug.toLowerCase().slice(0, 60);
  const link = await prisma.promoLink.findUnique({
    where: { slug },
    include: { promo: { select: { code: true } } },
  });

  const locale = pickLinkLocale({
    forced: link?.locale,
    cookie: request.cookies.get("NEXT_LOCALE")?.value,
    acceptLanguage: request.headers.get("accept-language"),
  });

  // Неизвестная или выключенная ссылка — на главную, чтобы напечатанный QR не вёл в «404»
  if (!link || !link.isActive) {
    // Учитываем, чтобы найти «потерянные» QR-коды (удалённая, переименованная или выключенная ссылка)
    if (!isBotUserAgent(request.headers.get("user-agent"))) {
      await recordLinkMiss(slug, link ? "DISABLED" : "UNKNOWN").catch((error) => console.error("[go] не удалось записать промах", error));
    }
    return redirect(linkRedirectPath({ target: "HOME", locale, utmSource: "", utmMedium: "", utmCampaign: "" }));
  }

  let targetSlug: string | null = null;
  if (link.target === "CATEGORY" && link.targetId) {
    const category = await prisma.category.findFirst({ where: { id: link.targetId, isActive: true }, select: { slug: true } });
    targetSlug = category?.slug ?? null;
  } else if (link.target === "PRODUCT" && link.targetId) {
    const product = await prisma.product.findFirst({
      where: { id: link.targetId, isActive: true, showOnSite: true, category: { isActive: true } },
      select: { slug: true },
    });
    // Товар, скрытый из-за склада, не откроется — тогда ведём в меню
    const hidden = product ? (await getStockHiddenProductIds()).includes(link.targetId) : true;
    targetSlug = product && !hidden ? product.slug : null;
  }

  const userAgent = request.headers.get("user-agent");
  let visit: { visitId: string | null; used: boolean } = { visitId: null, used: false };
  if (!isBotUserAgent(userAgent)) {
    try {
      await countClick(link.id);
      const click = extractClickId(request.nextUrl.searchParams);
      const { device, os } = detectDevice(userAgent);
      visit = await recordVisit({
        linkId: link.id,
        click,
        cookieVisitId: request.cookies.get(VISIT_COOKIE)?.value,
        platform: detectPlatform({
          userAgent,
          referrer: request.headers.get("referer"),
          clickPlatform: click?.platform,
          utmSource: link.utmSource,
        }),
        // Страна — по IP через локальную базу; сам IP не сохраняется
        country: countryByIp(clientIpFrom(request.headers)),
        device,
        os,
        locale,
      });
    } catch (error) {
      console.error("[go] не удалось записать переход", error);
    }
  }

  const path = linkRedirectPath({
    target: link.target,
    targetSlug,
    locale,
    // Ссылку с этим ID клика уже использовали для заказа — без акции, с пометкой для плашки
    promoCode: visit.used ? null : (link.promo?.code ?? null),
    utmSource: link.utmSource,
    utmMedium: link.utmMedium,
    utmCampaign: link.utmCampaign || link.slug,
  });
  const response = redirect(visit.used ? `${path}${path.includes("?") ? "&" : "?"}link=used` : path);
  if (visit.visitId) {
    // Связывает будущий заказ с этим переходом; только для сервера, 30 дней
    const secure = getSiteUrl().startsWith("https:") ? "; Secure" : "";
    response.headers.append(
      "Set-Cookie",
      `${VISIT_COOKIE}=${visit.visitId}; Path=/; Max-Age=${VISIT_COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure}`
    );
  }
  return response;
}

async function countClick(linkId: string) {
  const day = new Date(`${chisinauToday()}T00:00:00Z`);
  const now = new Date();
  await prisma.$transaction([
    prisma.promoLink.update({ where: { id: linkId }, data: { clicks: { increment: 1 }, lastClickAt: now } }),
    prisma.promoLinkDay.upsert({
      where: { linkId_day: { linkId, day } },
      create: { linkId, day, clicks: 1 },
      update: { clicks: { increment: 1 } },
    }),
  ]);
}

function redirect(path: string) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${getSiteUrl()}${path}`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
