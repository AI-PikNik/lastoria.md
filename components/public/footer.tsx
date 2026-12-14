import { getTranslations } from "next-intl/server";
import { Clock, MapPin, Phone } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { renderCopyright, telHref, type PublicSettings } from "@/lib/settings";
import type { AppLocale } from "@/lib/i18n/locales";
import { CheckeredStrip, FlagMark, OliveBranch, TextLogo } from "@/theme/decor";
import { hasVisibleAgeRestricted } from "@/lib/site-availability";
import { footerColumnsFor } from "@/lib/footer-layout";


export async function Footer({ locale, settings }: { locale: AppLocale; settings: PublicSettings }) {
  const [t, tMeta, showAgePolicy] = await Promise.all([
    getTranslations({ locale, namespace: "footer" }),
    getTranslations({ locale, namespace: "meta" }),
    hasVisibleAgeRestricted(),
  ]);
  // Колонки ссылок из «Настройки → Подвал сайта»; «Алкоголь 18+» — только пока на сайте есть товары 18+
  const defaultTitles = [t("columnInfo"), t("columnDocs")];
  const columns = footerColumnsFor(settings.footerLayout, locale, { showAgePolicy })
    .map((col, i) => ({ ...col, title: col.title ?? defaultTitles[i] }))
    .filter((col) => col.links.length > 0);

  return (
    <footer className="mt-16 text-cream">
      <CheckeredStrip />
      <div className="bg-charcoal">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1.4fr]">
          <div>
            <TextLogo
              name={settings.name}
              subtitle={tMeta("subtitle")}
              className="[&>span:first-child]:text-fire-light [&>span:last-child]:text-cream/80"
            />
            <p className="mt-3 max-w-sm text-sm text-cream/75">{t("about")}</p>
            <p className="mt-3 font-accent text-lg italic text-gold">{tMeta("tagline")}</p>
            <div className="mt-3 flex items-center gap-2">
              <FlagMark />
              <OliveBranch className="text-gold" />
            </div>
          </div>
          <div className="space-y-3 text-sm">
            <p className="font-display text-base font-semibold text-fire-light">{t("contactsTitle")}</p>
            <a href={telHref(settings.phone)} className="flex min-h-11 items-center gap-2 text-cream/85 hover:text-cream">
              <Phone className="size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="sr-only">{t("phone")}: </span>
                {settings.phone}
              </span>
            </a>
            <p className="flex items-start gap-2 text-cream/85">
              <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="sr-only">{t("address")}: </span>
                {settings.address}
              </span>
            </p>
            {settings.hours && (
              <p className="flex items-start gap-2 text-cream/85">
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="sr-only">{t("hours")}: </span>
                  {settings.hours}
                </span>
              </p>
            )}
          </div>
          {/* На телефоне — две колонки рядом: подвал короче, группы видны сразу */}
          <nav aria-label={t("info")} className="grid grid-cols-2 gap-x-6 gap-y-6 text-sm sm:col-span-2 lg:col-span-1">
            {columns.map((col, i) => (
              <div key={i}>
                <p className="mb-1 font-display text-base font-semibold text-fire-light">{col.title}</p>
                <ul>
                  {col.links.map((link) => (
                    <li key={link.key}>
                      <Link href={link.href} className="inline-flex min-h-9 items-center text-cream/80 hover:text-cream hover:underline">
                        {t(`links.${link.key}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="border-t border-cream/10">
          <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-cream/60">
            {settings.copyright
              ? renderCopyright(settings.copyright, settings.name)
              : `© ${new Date().getFullYear()} ${settings.name}. ${t("rights")}`}
          </p>
        </div>
        <div aria-hidden="true" className="flag-stripe h-1" />
      </div>
    </footer>
  );
}
