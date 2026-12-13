import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CalendarClock, ShoppingBag, Sparkles, Ticket, Users } from "lucide-react";
import { resolveLocaleParam } from "@/lib/i18n/server";
import { getPublicSettings } from "@/lib/settings";
import { buildMetadata } from "@/lib/seo";
import { formatDate, formatMoney } from "@/lib/format";
import { getShowcasePromos } from "@/lib/promo-showcase";
import { discountBadge } from "@/lib/promo-showcase-calc";
import { Link } from "@/i18n/navigation";
import Image from "@/components/ui/safe-image";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { ProductCard } from "@/components/public/product-card";
import { PromoCodeCopy } from "@/components/public/promo-code-copy";
import { SectionTitle } from "@/theme/decor";

export async function generateMetadata({ params }: PageProps<"/[locale]/promotions">): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const [settings, t, promos] = await Promise.all([
    getPublicSettings(locale),
    getTranslations({ locale, namespace: "promotions" }),
    getShowcasePromos(locale),
  ]);
  const meta = buildMetadata({
    locale,
    path: "/promotions",
    title: t("title"),
    description: t("description", { brand: settings.name }),
    siteName: settings.name,
  });
  // Пустой раздел поисковикам не показываем
  return promos.length ? meta : { ...meta, robots: { index: false, follow: true } };
}

export default async function PromotionsPage({ params }: PageProps<"/[locale]/promotions">) {
  const locale = await resolveLocaleParam(params);
  const [t, tNav, promos] = await Promise.all([
    getTranslations({ locale, namespace: "promotions" }),
    getTranslations({ locale, namespace: "nav" }),
    getShowcasePromos(locale),
  ]);
  const money = (v: number) => formatMoney(v, locale);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-5">
      <Breadcrumbs
        locale={locale}
        label={tNav("breadcrumbs")}
        items={[
          { name: tNav("home"), path: "/" },
          { name: t("title"), path: "/promotions" },
        ]}
      />
      <SectionTitle as="h1" title={t("title")} subtitle={t("subtitle")} className="my-6" />

      {promos.length === 0 ? (
        <div className="mx-auto max-w-xl rounded-xl border border-border-strong/60 bg-card px-6 py-10 text-center">
          <p className="text-lg">{t("empty")}</p>
          <Link href="/menu" className="mt-5 inline-flex h-11 items-center rounded-md bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90">
            {t("toMenu")}
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {promos.map((promo, index) => (
            <article
              key={promo.id}
              aria-labelledby={`promo-${promo.id}`}
              className="overflow-hidden rounded-2xl border border-border-strong/60 bg-card shadow-sm"
            >
              <div className="grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="relative flex min-h-44 items-center justify-center overflow-hidden bg-gradient-to-br from-primary to-[#5a1414] md:min-h-full">
                  {promo.imageUrl ? (
                    <Image
                      src={promo.imageUrl}
                      alt=""
                      fill
                      sizes="(min-width: 768px) 40vw, 100vw"
                      className="object-cover"
                      loading={index === 0 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : undefined}
                    />
                  ) : (
                    <Sparkles className="absolute left-5 top-5 size-8 text-white/25" aria-hidden="true" />
                  )}
                  <span className="relative m-4 rounded-full bg-background px-5 py-2 font-display text-3xl font-bold text-primary shadow-lg sm:text-4xl">
                    {discountBadge(promo.type, promo.value, money)}
                    {promo.type === "PRODUCT_OVERRIDE" && <span className="ml-2 align-middle text-base font-semibold">{t("specialPrice")}</span>}
                  </span>
                </div>
                <div className="space-y-4 p-5 sm:p-7">
                  <h2 id={`promo-${promo.id}`} className="font-display text-2xl font-bold text-primary">
                    {promo.title}
                  </h2>
                  {promo.description && <p className="whitespace-pre-line leading-relaxed text-foreground/90">{promo.description}</p>}

                  <ul className="space-y-2 text-[0.95rem]">
                    <li className="flex items-center gap-2">
                      <CalendarClock className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {t("until", { date: formatDate(promo.endsAt, locale) })}
                    </li>
                    {promo.minOrderAmount != null && (
                      <li className="flex items-center gap-2">
                        <ShoppingBag className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        {t("minOrder", { amount: money(promo.minOrderAmount) })}
                      </li>
                    )}
                    {promo.scope === "CART" && (
                      <li className="flex items-center gap-2">
                        <ShoppingBag className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        {t("wholeOrder")}
                      </li>
                    )}
                    {(promo.remaining != null || promo.onePerPhone) && (
                      <li className="flex items-center gap-2">
                        <Users className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        {[promo.remaining != null ? t("remaining", { count: promo.remaining }) : null, promo.onePerPhone ? t("onePerPhone") : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </li>
                    )}
                  </ul>

                  {promo.categories.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold">{t("groups")}</p>
                      <div className="flex flex-wrap gap-2">
                        {promo.categories.map((c) => (
                          <Link
                            key={c.slug}
                            href={`/menu/group/${c.slug}`}
                            className="inline-flex h-11 items-center rounded-full border border-border-strong bg-background px-4 font-semibold hover:border-primary hover:text-primary"
                          >
                            {c.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-surface px-4 py-3">
                    <Ticket className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    {promo.code ? (
                      <>
                        <span className="text-sm">
                          <b>{t("code")}</b> — {t("codeHint")}
                        </span>
                        <PromoCodeCopy code={promo.code} copyLabel={t("copy")} copiedLabel={t("copied")} />
                      </>
                    ) : (
                      <span className="text-sm font-medium">{t("auto")}</span>
                    )}
                  </div>

                  {promo.products.length === 0 && (
                    <Link
                      href="/menu"
                      className="inline-flex h-11 items-center rounded-md bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      {t("toMenu")}
                    </Link>
                  )}
                </div>
              </div>

              {promo.products.length > 0 && (
                <div className="border-t border-border bg-background/60 p-5 sm:p-7">
                  <h3 className="mb-4 font-display text-xl font-bold">{t("products")}</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                    {promo.products.map((product, i) => (
                      // Первые фото первой акции видны сразу — грузим их в первую очередь
                      <ProductCard key={product.id} product={product} locale={locale} priority={index === 0 && i < 2 && !promo.imageUrl} />
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
