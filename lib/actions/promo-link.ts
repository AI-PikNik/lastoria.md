"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { clientIpFrom } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import { pickLocalized } from "@/lib/i18n/translate";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/locales";
import { countPromoUses } from "@/lib/promo-limits";
import { remainingUses } from "@/lib/promo-limits-calc";
import { getActiveVisit } from "@/lib/link-visits";

export interface PromoCodeInfo {
  status: "active" | "ended" | "invalid" | "used";
  name: string;
  /** Сколько мест осталось (null — без лимита) */
  remaining: number | null;
}

/** Что за акция по коду из рекламной ссылки (?promo=…) — для плашки на сайте */
export async function describePromoCode(rawCode: string, localeInput: string): Promise<PromoCodeInfo> {
  const invalid: PromoCodeInfo = { status: "invalid", name: "", remaining: null };
  const code = String(rawCode ?? "").trim().toUpperCase().slice(0, 50);
  if (!/^[A-Z0-9_-]+$/.test(code)) return invalid;

  // Тот же лимит, что и для ввода промокода в корзине — от подбора кодов
  const ip = clientIpFrom(await headers());
  if (!rateLimit(`promo:${ip}`, 30, 10 * 60 * 1000).allowed) return invalid;

  const promo = await prisma.promo.findFirst({ where: { code: { equals: code, mode: "insensitive" } } });
  if (!promo || promo.channel === "STAFF") return invalid;

  const locale = isLocale(localeInput) ? localeInput : DEFAULT_LOCALE;
  const name = pickLocalized(promo.publicNames, locale, promo.name);
  const now = new Date();
  const remaining =
    promo.maxUses != null ? remainingUses(promo.maxUses, (await countPromoUses([promo.id])).get(promo.id) ?? 0) : null;
  const active = promo.isActive && promo.startsAt <= now && promo.endsAt >= now && remaining !== 0;
  // «Только по ссылке»: действует лишь при активном (не погашенном) переходе по ссылке с этой акцией
  if (active && promo.linkOnly && (await getActiveVisit())?.promoId !== promo.id) return { status: "used", name, remaining: null };
  return { status: active ? "active" : "ended", name, remaining };
}
