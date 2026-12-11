"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Tag, X } from "lucide-react";
import { useCart } from "@/components/cart/cart-context";
import { describePromoCode, type PromoCodeInfo } from "@/lib/actions/promo-link";
import { cn } from "@/lib/utils";

/**
 * Переход по рекламной ссылке или QR-коду (?promo=КОД): промокод сам
 * подставляется в корзину, а сверху показывается плашка с названием акции.
 * Параметр promo убирается из адреса, чтобы ссылку не пересылали с ним дальше.
 */
export function PromoLinkBanner() {
  const t = useTranslations("promoLink");
  const locale = useLocale();
  const { setPromoCode } = useCart();
  const [info, setInfo] = React.useState<PromoCodeInfo | null>(null);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("promo")?.trim().toUpperCase().slice(0, 50);
    const used = url.searchParams.get("link") === "used";
    if (!code && !used) return;
    url.searchParams.delete("promo");
    url.searchParams.delete("link");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    // Ссылку с этим ID клика уже использовали для заказа (её переслали или открыли повторно)
    if (used) {
      queueMicrotask(() => setInfo({ status: "used", name: "", remaining: null }));
      return;
    }
    if (!code) return;
    if (!/^[A-Z0-9_-]+$/.test(code)) return;
    let cancelled = false;
    describePromoCode(code, locale)
      .then((result) => {
        if (cancelled || result.status === "invalid") return;
        if (result.status === "active") setPromoCode(code);
        setInfo(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Только при первом открытии страницы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!info) return null;
  const active = info.status === "active";
  const title = info.status === "used" ? t("used") : t(active ? "active" : "ended", { name: info.name });

  return (
    <div
      role="status"
      className={cn("border-b", active ? "border-olive/40 bg-olive text-cream" : "border-brick/30 bg-accent/10 text-brick")}
    >
      <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-2.5 text-sm sm:items-center">
        <Tag className="mt-0.5 size-4 shrink-0 sm:mt-0" aria-hidden="true" />
        <p className="flex-1">
          <b>{title}</b>
          {active && (
            <>
              {" · "}
              {t("hint")}
              {info.remaining != null && <> · {t("remaining", { count: info.remaining })}</>}
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => setInfo(null)}
          className="-m-1 rounded p-1 opacity-80 hover:opacity-100"
          aria-label={t("close")}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
