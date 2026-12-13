"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronRight, Plus } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import type { CardVariant } from "@/lib/catalog";
import type { AppLocale } from "@/lib/i18n/locales";
import { useCart } from "@/components/cart/cart-context";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Price } from "./price";

/**
 * Товар с несколькими вариантами (размерами): выбор прямо из карточки в
 * нижней панели — без перехода на страницу товара. Касание варианта
 * добавляет его в корзину.
 */
export function VariantPicker({
  productId,
  name,
  slug,
  variants,
  locale,
}: {
  productId: string;
  name: string;
  slug: string;
  variants: CardVariant[];
  locale: AppLocale;
}) {
  const t = useTranslations("product");
  const tCart = useTranslations("cart");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { addItem } = useCart();
  const [open, setOpen] = React.useState(false);

  const add = (variant: CardVariant) => {
    addItem({ productId, variantKey: variant.key, qty: 1 });
    setOpen(false);
    toast.success(t("added", { name: `${name} (${variant.name})` }), {
      action: { label: tCart("title"), onClick: () => router.push("/cart") },
    });
  };

  return (
    <>
      <Button type="button" className="shrink-0 px-3" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${t("choose")}: ${name}`}>
        <Plus aria-hidden="true" />
        <span>{t("choose")}</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" closeLabel={tCommon("close")} className="mx-auto w-full max-w-lg sm:bottom-6 sm:rounded-2xl sm:border">
          <SheetTitle className="pr-10 font-display text-xl font-bold">{name}</SheetTitle>
          <SheetDescription className="mb-3 text-sm text-muted-foreground">{t("chooseSize")}</SheetDescription>
          <ul className="space-y-2">
            {variants.map((v) => (
              <li key={v.key}>
                <button
                  type="button"
                  onClick={() => add(v)}
                  className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border-2 border-border-strong bg-card px-4 py-2 text-left transition-colors hover:border-primary active:scale-[0.99]"
                >
                  <span className="font-semibold">{v.name}</span>
                  <span className="flex items-center gap-3">
                    <Price price={v.price} oldPrice={v.oldPrice} locale={locale} />
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
                      <Plus className="size-5" />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link href={`/menu/${slug}`} className="mt-4 inline-flex items-center gap-1 self-start text-sm text-primary hover:underline" onClick={() => setOpen(false)}>
            {t("details")}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </SheetContent>
      </Sheet>
    </>
  );
}
