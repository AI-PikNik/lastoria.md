import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getSiteUrl } from "@/lib/site-url";
import { getCategoryOptions, getProductOptions } from "@/lib/admin-data";
import { daysAgo, getLinkPromoOptions, linkPeriodClicks, promoOrderStats } from "@/lib/promo-links-data";
import { PromoLinkForm } from "@/components/admin/promo-link-form";
import { CopyLinkButton, LinkQr } from "@/components/admin/link-qr";
import { LinkAnalyticsView } from "@/components/admin/link-analytics";
import { linkAnalytics } from "@/lib/link-visits";
import { getAdminT } from "@/lib/admin-i18n/server";
import { getPublicSettings } from "@/lib/settings";

export const metadata = { title: "Ссылка и QR-код" };

export default async function PromoLinkPage({ params, searchParams }: PageProps<"/admin/links/[id]">) {
  await requireModule("links");
  const tt = await getAdminT();
  const { id } = await params;
  const query = await searchParams;
  const range = ["1", "7", "30", "90", "all"].includes(String(query.period)) ? String(query.period) : "30";
  const link = await prisma.promoLink.findUnique({
    where: { id },
    include: { promo: { select: { id: true, name: true, code: true, maxUses: true, onePerPhone: true } } },
  });
  if (!link) notFound();

  const [categories, products, promos, periods, days, promoStats, analytics] = await Promise.all([
    getCategoryOptions(),
    getProductOptions(),
    getLinkPromoOptions(),
    linkPeriodClicks([link.id]),
    prisma.promoLinkDay.findMany({ where: { linkId: link.id, day: { gte: daysAgo(30) } }, orderBy: { day: "desc" } }),
    link.promo ? promoOrderStats(link.promo.id) : Promise.resolve(null),
    linkAnalytics({ linkId: link.id, from: range === "all" ? undefined : daysAgo(Number(range)) }),
  ]);
  const period = periods.get(link.id) ?? { d7: 0, d30: 0 };
  const site = getSiteUrl();
  const url = `${site}/go/${link.slug}`;
  const maxDay = Math.max(1, ...days.map((d) => d.clicks));

  return (
    <div className="space-y-6">
      <Link href="/admin/links" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {tt("Все ссылки")}
      </Link>
      <div>
        <h1 className="font-display text-2xl font-bold">{link.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="break-all rounded bg-muted px-2 py-1 text-sm">{url}</code>
          <CopyLinkButton url={url} />
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            {tt("Проверить")}{" "}<ExternalLink className="size-3.5" />
          </a>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
        <PromoLinkForm
          siteUrl={site}
          categories={categories}
          products={products}
          promos={promos}
          link={{
            id: link.id,
            name: link.name,
            slug: link.slug,
            target: link.target,
            targetId: link.targetId,
            locale: link.locale,
            promoId: link.promoId,
            utmSource: link.utmSource,
            utmMedium: link.utmMedium,
            utmCampaign: link.utmCampaign,
            isActive: link.isActive,
            clicks: link.clicks,
          }}
        />

        <aside className="space-y-4 lg:sticky lg:top-4">
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-3 font-semibold">{tt("QR-код")}</h2>
            <LinkQr url={url} filename={`lastoria-qr-${link.slug}`} defaultCaption={(await getPublicSettings("ro")).name} />
          </section>

          <section className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h2 className="font-semibold">{tt("Открытия ссылки")}</h2>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                ["Всего", link.clicks],
                ["7 дней", period.d7],
                ["30 дней", period.d30],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-muted/60 p-2">
                  <dd className="text-xl font-bold">{value}</dd>
                  <dt className="text-xs text-muted-foreground">{tt(String(label))}</dt>
                </div>
              ))}
            </dl>
            {link.lastClickAt && <p className="text-xs text-muted-foreground">{tt("Последний:")}{" "}{formatDateTime(link.lastClickAt)}</p>}
            {days.length > 0 && (
              <ul className="space-y-1 text-xs" aria-label={tt("Переходы по дням")}>
                {days.map((d) => (
                  <li key={d.day.toISOString()} className="flex items-center gap-2">
                    <span className="w-12 shrink-0 tabular-nums text-muted-foreground">
                      {d.day.toISOString().slice(8, 10)}.{d.day.toISOString().slice(5, 7)}
                    </span>
                    <span className="h-2 rounded-full bg-primary/70" style={{ width: `${(d.clicks / maxDay) * 100}%` }} />
                    <span className="tabular-nums">{d.clicks}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              {tt("Все открытия людьми, включая повторные; превью ссылок в соцсетях и мессенджерах (боты) не учитываются. Уникальные переходы и заказы — в «Аналитике переходов» ниже.")}
            </p>
          </section>

          {link.promo && promoStats && (
            <section className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
              <h2 className="font-semibold">{tt("Акция «")}{link.promo.name}»</h2>
              <p>
                {tt("Заказов с акцией:")}{" "}<b>{promoStats.orders}</b>
                {link.promo.maxUses != null && <> {tt("из")}{" "}{link.promo.maxUses}</>} {tt("· на сумму")}{" "}
                <b>{formatMoney(promoStats.revenue, "admin")}</b>
              </p>
              {link.promo.onePerPhone && <p className="text-muted-foreground">{tt("Один заказ на номер телефона")}</p>}
              <p className="text-xs text-muted-foreground">
                {tt("Все заказы с промокодом")}{" "}{link.promo.code}{tt(", в том числе введённым вручную и по другим ссылкам. Отменённые не считаются.")}
              </p>
              <Link href={`/admin/promos/${link.promo.id}`} className="text-primary hover:underline">
                {tt("Настроить акцию и лимит")}
              </Link>
            </section>
          )}
        </aside>
      </div>

      <LinkAnalyticsView data={analytics} period={range} basePath={`/admin/links/${link.id}`} />
    </div>
  );
}
