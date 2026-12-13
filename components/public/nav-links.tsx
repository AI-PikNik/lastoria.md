"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { href: "/menu", key: "menu" },
  { href: "/promotions", key: "promotions" },
  { href: "/delivery", key: "delivery" },
  { href: "/about", key: "about" },
  { href: "/contacts", key: "contacts" },
] as const;

export function NavLinks({
  className,
  itemClassName,
  onNavigate,
  showPromotions = false,
}: {
  className?: string;
  itemClassName?: string;
  onNavigate?: () => void;
  /** «Акции» — только когда в разделе есть что показать */
  showPromotions?: boolean;
}) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <ul className={className}>
      {NAV_ITEMS.filter((item) => showPromotions || item.href !== "/promotions").map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative inline-flex h-11 items-center font-semibold transition-colors hover:text-primary",
                active ? "text-primary" : "text-foreground/85",
                itemClassName
              )}
            >
              {t(item.key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
