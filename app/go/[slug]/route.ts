import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSiteUrl } from "@/lib/site-url";
import { getStockHiddenProductIds } from "@/lib/site-availability";
import { chisinauToday, isBotUserAgent, linkRedirectPath, pickLinkLocale } from "@/lib/promo-link";

/**
 * Рекламная ссылка / QR-код: /go/<slug>.
 * Определяет язык посетителя, считает переход и ведёт на нужную страницу с
 * промокодом акции и UTM-метками. Ответ 302 без кэша: куда ведёт ссылка,
 * можно менять в админке, не перепечатывая QR-код.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/go/[slug]">) {
  const { slug } = await ctx.params;
  const link = await prisma.promoLink.findUnique({
    where: { slug: slug.toLowerCase().slice(0, 60) },
    include: { promo: { select: { code: true } } },
  });

  const locale = pickLinkLocale({
    forced: link?.locale,
    cookie: request.cookies.get("NEXT_LOCALE")?.value,
    acceptLanguage: request.headers.get("accept-language"),
  });

  // Неизвестная или выключенная ссылка — на главную, чтобы напечатанный QR не вёл в «404»
  if (!link || !link.isActive) {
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

  if (!isBotUserAgent(request.headers.get("user-agent"))) {
    await countClick(link.id).catch((error) => console.error("[go] не удалось записать переход", error));
  }

  return redirect(
    linkRedirectPath({
      target: link.target,
      targetSlug,
      locale,
      promoCode: link.promo?.code ?? null,
      utmSource: link.utmSource,
      utmMedium: link.utmMedium,
      utmCampaign: link.utmCampaign || link.slug,
    })
  );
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
