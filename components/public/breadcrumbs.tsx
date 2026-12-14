import { ChevronRight, Home } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/i18n/locales";
import { breadcrumbJsonLd, type BreadcrumbItem } from "@/lib/seo";
import { JsonLd } from "@/components/seo/json-ld";

/**
 * Хлебные крошки + BreadcrumbList JSON-LD. Последний элемент — текущая страница.
 * Ссылки — заметные «таблетки» высотой 44 px: по ним легко попасть пальцем и
 * мышью (раньше это был мелкий серый текст, и по нему промахивались).
 */
export function Breadcrumbs({ items, locale, label }: { items: BreadcrumbItem[]; locale: AppLocale; label: string }) {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(items, locale)} />
      <nav aria-label={label} className="text-sm">
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {items.map((item, index) => {
            const last = index === items.length - 1;
            return (
              <li key={item.path} className="flex items-center gap-1">
                {last ? (
                  <span aria-current="page" className="inline-flex min-h-11 items-center px-2 font-semibold text-foreground">
                    {item.name}
                  </span>
                ) : (
                  <>
                    <Link
                      href={item.path}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border-strong bg-card/80 px-4 font-medium text-primary shadow-sm transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {index === 0 && <Home className="size-4 shrink-0" aria-hidden="true" />}
                      {item.name}
                    </Link>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
