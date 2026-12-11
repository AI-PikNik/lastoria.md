import "server-only";

import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import { calculateCartPricing, type CartPricingItemInput } from "@/lib/pricing";
import { fetchActivePromos, isCodeUsable, promosForCode, promosForStaff } from "@/lib/pricing-data";
import { isAgeRestricted } from "@/lib/catalog";
import { pickLocalized, pickTranslation } from "@/lib/i18n/translate";
import { DEFAULT_LOCALE, isLocale, type AppLocale } from "@/lib/i18n/locales";
import { parseVariants } from "@/lib/variants";
import type { LocalCartItem } from "@/lib/cart-types";
import { imageFitFor, type ImageFit } from "@/lib/image-fit";
import { getSiteAvailability } from "@/lib/site-availability";
import { blockedPromos, isLimited, type PromoBlockReason } from "@/lib/promo-limits";

export interface PricedCartLine {
  productId: string;
  variantKey: string | null;
  variantName: string | null;
  qty: number;
  name: string;
  slug: string;
  imageUrl: string | null;
  imageFit: ImageFit;
  ageRestricted: boolean;
  unitPrice: number;
  originalLineTotal: number;
  discount: number;
  lineTotal: number;
}

export interface PricedCart {
  lines: PricedCartLine[];
  subtotal: number;
  discountTotal: number;
  total: number;
  appliedPromos: { id: string; name: string; discountAmount: number }[];
  removedProductIds: string[];
  /** Введённый промокод найден и действует */
  promoCodeValid: boolean | null;
  /** Акции, которые подошли бы, но не применены: лимит исчерпан / номер уже участвовал */
  blockedPromos: { id: string; name: string; reason: PromoBlockReason }[];
  requiresAgeConfirm: boolean;
}

/** Серверный пересчёт корзины: цены и промо берутся только из БД. */
export async function resolveCartPricing(
  items: LocalCartItem[],
  promoCode?: string | null,
  /** staff — заказ из админки: роль сотрудника и выбранные им скидки; phone — для акций «один раз на номер» */
  options: {
    staff?: { role: string; promoIds: string[] };
    phone?: string | null;
    /** Акция активного перехода по рекламной ссылке (для акций «только по ссылке») */
    linkPromoId?: string | null;
  } = {}
) {
  const safeItems = items.slice(0, 50);
  const products = safeItems.length
    ? await prisma.product.findMany({
        where: {
          id: { in: safeItems.map((i) => i.productId) },
          isActive: true,
          // Товары «только в зале» продаются лишь через админку
          ...(options.staff ? {} : { showOnSite: true }),
          category: { isActive: true },
        },
        include: { translations: true, category: true },
      })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  // Сайт: товары и варианты, которых нет на складе, не продаются (в админке — продаются)
  const availability = options.staff ? null : await getSiteAvailability();

  const removedProductIds: string[] = [];
  const validItems: LocalCartItem[] = [];
  for (const item of safeItems) {
    const product = productMap.get(item.productId);
    const qty = Math.min(Math.max(Math.trunc(item.qty), 0), 50);
    if (!product || qty <= 0) {
      removedProductIds.push(item.productId);
      continue;
    }
    const variants = parseVariants(product.variants);
    // Вариант, которого больше нет, — строка удаляется из корзины (а не продаётся по базовой цене)
    if (item.variantKey && !variants.some((v) => v.key === item.variantKey)) {
      removedProductIds.push(item.productId);
      continue;
    }
    const stock = availability?.get(product.id);
    if (availability && (!stock || !stock.visible)) {
      removedProductIds.push(item.productId);
      continue;
    }
    // Товар с вариантами без выбранного варианта — берём первый доступный вариант
    const variantKey = item.variantKey ?? variants.find((v) => !stock?.unavailableVariants.includes(v.key))?.key ?? null;
    if (variantKey && stock?.unavailableVariants.includes(variantKey)) {
      removedProductIds.push(item.productId);
      continue;
    }
    validItems.push({ productId: item.productId, variantKey, qty });
  }

  const pricingItems: CartPricingItemInput[] = validItems.map((item) => {
    const product = productMap.get(item.productId)!;
    const variant = parseVariants(product.variants).find((v) => v.key === item.variantKey);
    return {
      id: `${item.productId}:${item.variantKey ?? ""}`,
      productId: product.id,
      categoryId: product.categoryId,
      kind: product.category.kind,
      unitPrice: Math.max(toNumber(product.price) + (variant?.priceDelta ?? 0), 0),
      qty: item.qty,
    };
  });

  const allPromos = await fetchActivePromos();
  const promos = options.staff
    ? promosForStaff(allPromos, options.staff.role, options.staff.promoIds)
    : promosForCode(allPromos, promoCode, options.linkPromoId);
  const now = new Date();
  let result = calculateCartPricing(pricingItems, promos, now);

  // Лимиты акций проверяем только для тех, что реально дали скидку
  const appliedIds = new Set(result.appliedPromos.map((p) => p.id));
  const limitedApplied = promos.filter((p) => appliedIds.has(p.id) && isLimited(p));
  const blocks = await blockedPromos(limitedApplied, options.phone);
  const blocked = limitedApplied
    .filter((p) => blocks.has(p.id))
    .map((p) => ({ promo: p, reason: blocks.get(p.id)! }));
  if (blocked.length > 0) {
    result = calculateCartPricing(pricingItems, promos.filter((p) => !blocks.has(p.id)), now);
  }
  // Ограниченные акции в итоговом расчёте — при оформлении их лимит проверяется ещё раз под блокировкой
  const finalIds = new Set(result.appliedPromos.map((p) => p.id));
  const limitedPromos = promos.filter((p) => finalIds.has(p.id) && isLimited(p));

  const normalizedCode = promoCode?.trim().toUpperCase() || null;
  const promoCodeValid = normalizedCode ? isCodeUsable(allPromos, normalizedCode, options.linkPromoId) : null;

  return { productMap, validItems, result, removedProductIds, promoCodeValid, blocked, limitedPromos };
}

export async function buildPricedCart(
  items: LocalCartItem[],
  localeInput: string,
  promoCode?: string | null,
  phone?: string | null,
  linkPromoId?: string | null
): Promise<PricedCart> {
  const locale: AppLocale = isLocale(localeInput) ? localeInput : DEFAULT_LOCALE;
  if (!Array.isArray(items) || items.length === 0) {
    return {
      lines: [],
      subtotal: 0,
      discountTotal: 0,
      total: 0,
      appliedPromos: [],
      removedProductIds: [],
      promoCodeValid: null,
      blockedPromos: [],
      requiresAgeConfirm: false,
    };
  }

  const { productMap, validItems, result, removedProductIds, promoCodeValid, blocked } =
    await resolveCartPricing(items, promoCode, { phone, linkPromoId });

  const lines: PricedCartLine[] = result.items.map((item, index) => {
    const original = validItems[index];
    const product = productMap.get(original.productId)!;
    const variant = parseVariants(product.variants).find((v) => v.key === original.variantKey);
    const { values } = pickTranslation(product.translations, locale, ["name"] as const);
    return {
      productId: product.id,
      variantKey: original.variantKey ?? null,
      variantName: variant ? pickLocalized(variant.names, locale, variant.key) : null,
      qty: item.qty,
      name: values.name || product.slug,
      slug: product.slug,
      imageUrl: product.imageUrl,
      imageFit: imageFitFor(product.category.kind),
      ageRestricted: isAgeRestricted(product),
      unitPrice: item.unitPrice,
      originalLineTotal: item.originalLineTotal,
      discount: item.discount,
      lineTotal: item.lineTotal,
    };
  });

  return {
    lines,
    subtotal: result.subtotal,
    discountTotal: result.discountTotal,
    total: result.total,
    appliedPromos: result.appliedPromos.map((p) => ({
      id: p.id,
      name: pickLocalized(p.publicNames, locale, p.name),
      discountAmount: p.discountAmount,
    })),
    removedProductIds,
    promoCodeValid,
    blockedPromos: blocked.map(({ promo, reason }) => ({
      id: promo.id,
      name: pickLocalized(promo.publicNames ?? {}, locale, promo.name),
      reason,
    })),
    requiresAgeConfirm: lines.some((l) => l.ageRestricted),
  };
}
