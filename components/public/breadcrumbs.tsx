import { ChevronRight, Home } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/i18n/locales";
import { breadcrumbJsonLd, type BreadcrumbItem } from "@/lib/seo";
import { JsonLd } from "@/components/seo/json-ld";

/**
 * Хлебные крошки + BreadcrumbList JSON-LD. Последний элемент — текущая страница.
 * Ссылки — компактные «таблетки» высотой 28 px; зона нажатия расширена
 * невидимым полем до 44 px по высоте, чтобы попадать пальцем, не занимая места.
 */
export function Breadcrumbs({ items, locale, label }: { items: BreadcrumbItem[]; locale: AppLocale; label: string }) {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(items, locale)} />
      <nav aria-label={label} className="text-sm">
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1">
          {items.map((item, index) => {
            const last = index === items.length - 1;
            return (
              <li key={item.path} className="flex items-center gap-1">
                {last ? (
                  <span aria-current="page" className="inline-flex h-7 items-center px-1.5 font-semibold text-foreground">
                    {item.name}
                  </span>
                ) : (
                  <>
                    <Link
                      href={item.path}
                      className="relative inline-flex h-7 items-center gap-1 rounded-full border border-border-strong bg-card/80 px-3 text-[0.8125rem] font-medium text-primary transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {index === 0 && <Home className="size-3.5 shrink-0" aria-hidden="true" />}
                      {item.name}
                    </Link>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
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
