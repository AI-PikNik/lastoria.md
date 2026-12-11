"use server";

import { headers } from "next/headers";
import { buildPricedCart, type PricedCart } from "@/lib/cart-server";
import { clientIpFrom } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import type { LocalCartItem } from "@/lib/cart-types";
import { isValidMoldovanPhone, normalizeMoldovanPhone } from "@/lib/phone";
import { getActiveVisit } from "@/lib/link-visits";

/** Больше позиций в корзине не бывает — защита от запросов-гигантов */
const MAX_LINES = 60;

/** Пересчёт корзины на сервере (цены, промо, промокод, 18+) для страницы корзины/чекаута. */
export async function getCartPricing(
  items: LocalCartItem[],
  locale: string,
  promoCode?: string | null,
  /** Телефон с формы оформления — для акций «один раз на номер» */
  phone?: string | null
): Promise<PricedCart> {
  let code = typeof promoCode === "string" ? promoCode.slice(0, 50) : null;
  if (code) {
    // Подбор промокодов перебором: не больше 30 проверок кода за 10 минут с одного IP
    const ip = clientIpFrom(await headers());
    if (!rateLimit(`promo:${ip}`, 30, 10 * 60 * 1000).allowed) code = null;
  }
  const normalizedPhone = typeof phone === "string" && isValidMoldovanPhone(phone) ? normalizeMoldovanPhone(phone) : null;
  const visit = await getActiveVisit();
  return buildPricedCart(Array.isArray(items) ? items.slice(0, MAX_LINES) : [], locale, code, normalizedPhone, visit?.promoId);
}
