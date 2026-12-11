"use client";

import { useTranslations } from "next-intl";
import type { PricedCart } from "@/lib/cart-server";

/** Акции, которые подошли бы, но не применены: закончились места или номер уже участвовал */
export function PromoNotices({ data }: { data: PricedCart | null }) {
  const t = useTranslations("cart");
  if (!data || data.blockedPromos.length === 0) return null;
  return (
    <div role="status" className="space-y-1 rounded-md bg-accent/10 p-3 text-sm text-brick">
      {data.blockedPromos.map((p) => (
        <p key={p.id}>{t(p.reason === "used" ? "promoUsed" : "promoExhausted", { name: p.name })}</p>
      ))}
    </div>
  );
}
