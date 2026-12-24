import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/format";
import {
  calculateCartPricing,
  type CartPricingPromoInput,
  type CategoryKindValue,
} from "@/lib/pricing";

function toPromoInput(promo: Awaited<ReturnType<typeof prisma.promo.findMany>>[number]): CartPricingPromoInput {
  return {
    id: promo.id,
    name: promo.name,
    publicNames:
      promo.publicNames && typeof promo.publicNames === "object"
        ? (promo.publicNames as Record<string, string>)
        : {},
    code: promo.code,
    type: promo.type,
    value: toNumber(promo.value),
    scope: promo.scope,
    targetIds: Array.isArray(promo.targetIds) ? (promo.targetIds as string[]) : [],
    bundleQty: promo.bundleQty,
    minOrderAmount: promo.minOrderAmount != null ? toNumber(promo.minOrderAmount) : null,
    startsAt: promo.startsAt,
    endsAt: promo.endsAt,
    isActive: promo.isActive,
    stackable: promo.stackable,
    channel: promo.channel,
    staffRoles: Array.isArray(promo.staffRoles) ? (promo.staffRoles as string[]) : [],
    maxUses: promo.maxUses,
    onePerPhone: promo.onePerPhone,
    linkOnly: promo.linkOnly,
  };
}

/** Все действующие сейчас промо (с кодом и без). */
export const fetchActivePromos = cache(async (): Promise<CartPricingPromoInput[]> => {
  const now = new Date();
  const promos = await prisma.promo.findMany({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
  });
  return promos.map(toPromoInput);
});

/** Промо, которые действуют на сайте (всё, кроме «только админка») */
export function sitePromos(promos: CartPricingPromoInput[]) {
  return promos.filter((p) => p.channel !== "STAFF");
}

/**
 * Промо, которые применяются к корзине на сайте: автоматические (без кода) +
 * промо с кодом, если покупатель ввёл именно этот код (без учёта регистра).
 * Акция «только по ссылке» действует лишь при активном переходе по ссылке с
 * этой акцией (linkPromoId) — введённый вручную код её не включает.
 */
export function promosForCode(promos: CartPricingPromoInput[], code?: string | null, linkPromoId?: string | null) {
  const normalized = code?.trim().toUpperCase() || null;
  return sitePromos(promos).filter((p) =>
    p.linkOnly ? p.id === linkPromoId : !p.code || (normalized !== null && p.code.toUpperCase() === normalized)
  );
}

/** Введённый код существует и может действовать для этого посетителя */
export function isCodeUsable(promos: CartPricingPromoInput[], code: string, linkPromoId?: string | null): boolean {
  const normalized = code.trim().toUpperCase();
  return sitePromos(promos).some((p) => p.code?.toUpperCase() === normalized && (!p.linkOnly || p.id === linkPromoId));
}

/**
 * Промо, которые сотрудник с этой ролью может выбрать вручную в «Новом
 * заказе»: «только админка» и промо с кодом из «сайт и админка».
 */
export function staffSelectablePromos(promos: CartPricingPromoInput[], role: string) {
  return promos.filter(
    (p) => (p.channel === "STAFF" || (p.channel !== "SITE" && !!p.code)) && (p.staffRoles ?? []).includes(role)
  );
}

/**
 * Промо для заказа из админки: автоматические «сайт и админка» (без кода) +
 * выбранные сотрудником (только из доступных его роли).
 */
export function promosForStaff(promos: CartPricingPromoInput[], role: string, selectedIds: string[]) {
  const selectable = new Set(staffSelectablePromos(promos, role).map((p) => p.id));
  const selected = new Set(selectedIds.filter((id) => selectable.has(id)));
  return promos.filter((p) => (p.channel !== "SITE" && p.channel !== "STAFF" && !p.code) || selected.has(p.id));
}

export interface ProductPricing {
  price: number;
  oldPrice: number | null;
  hasDiscount: boolean;
  /** Публичные названия промо, давшего скидку { ro, ru, en, it } */
  promoNames: Record<string, string> | null;
}

export interface CatalogPricingInput {
  id: string;
  categoryId: string;
  kind: CategoryKindValue;
  price: unknown;
  oldPrice: unknown;
}

/**
 * Цена товара в каталоге с учётом автоматических промо.
 * Считается по каждому товару отдельно (1 шт.) и без промо на всю корзину и
 * промокодов — они видны только в корзине, иначе цены в каталоге «врут».
 */
export function computeCatalogPricing(
  products: CatalogPricingInput[],
  promos: CartPricingPromoInput[]
): Map<string, ProductPricing> {
  const itemPromos = sitePromos(promos).filter((p) => p.scope !== "CART" && !p.code && p.minOrderAmount == null);
  const map = new Map<string, ProductPricing>();
  const now = new Date();

  for (const product of products) {
    const basePrice = toNumber(product.price);
    const result = calculateCartPricing(
      [
        {
          id: product.id,
          productId: product.id,
          categoryId: product.categoryId,
          kind: product.kind,
          unitPrice: basePrice,
          qty: 1,
        },
      ],
      itemPromos,
      now
    );
    const line = result.items[0];
    const applied = result.appliedPromos[0];
    map.set(product.id, {
      price: line.lineTotal,
      oldPrice: line.discount > 0 ? basePrice : product.oldPrice ? toNumber(product.oldPrice) : null,
      hasDiscount: line.discount > 0,
      promoNames: applied ? (applied.publicNames ?? {}) : null,
    });
  }
  return map;
}
