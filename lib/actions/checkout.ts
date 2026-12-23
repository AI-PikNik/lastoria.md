"use server";

import { headers } from "next/headers";
import { orderingStatus, parseOrderHours } from "@/lib/order-hours";
import { prisma } from "@/lib/prisma";
import { newOrderToken } from "@/lib/order-token";
import type { Prisma } from "@/lib/generated/prisma/client";
import { checkoutSchema } from "@/lib/validation";
import { resolveCartPricing } from "@/lib/cart-server";
import { isAgeRestricted } from "@/lib/catalog";
import { rateLimit } from "@/lib/rate-limit";
import { clientIpFrom } from "@/lib/client-ip";
import { addressColumns } from "@/lib/address";
import { notifyNewOrder } from "@/lib/notifications";
import { toNumber } from "@/lib/format";
import { computeDeliveryFee } from "@/lib/delivery";
import { pickLocalized, pickTranslation } from "@/lib/i18n/translate";
import { parseVariants } from "@/lib/variants";
import { lockAndCheckPromoLimits, PromoLimitError } from "@/lib/promo-limits";
import { clearVisitCookie, convertVisit, getActiveVisit, lockActiveVisit } from "@/lib/link-visits";

export interface CheckoutActionState {
  ok: boolean;
  /** Ключ словаря (validation.*) для общей ошибки */
  error?: string;
  errorValues?: Record<string, string | number>;
  /** Ключи словаря по полям формы */
  fieldErrors?: Record<string, string>;
  orderToken?: string;
  removedProducts?: boolean;
  /** Сумма заказа изменилась — пересчитать корзину и показать новую сумму */
  priceChanged?: boolean;
}

export async function createOrder(rawInput: unknown): Promise<CheckoutActionState> {
  const headerList = await headers();
  const ip = clientIpFrom(headerList);

  const limit = rateLimit(`checkout:${ip}`, 5, 10 * 60 * 1000);
  if (!limit.allowed) return { ok: false, error: "validation.tooMany" };

  const parsed = checkoutSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0]?.toString() ?? "form";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message.startsWith("validation.") ? issue.message : "validation.checkForm";
    }
    return { ok: false, error: "validation.checkForm", fieldErrors };
  }

  const input = parsed.data;
  const locale = input.locale;

  // Вне часов приёма заказов сайт заказы не принимает (админка — всегда)
  const hoursRow = await prisma.settings.findUnique({ where: { id: "main" }, select: { orderHours: true } });
  if (!orderingStatus(parseOrderHours(hoursRow?.orderHours)).open) return { ok: false, error: "validation.closed" };

  // Переход по рекламной ссылке: заказ его «погасит», акция «только по ссылке» действует лишь при нём
  const visit = await getActiveVisit();
  const { productMap, validItems, result, removedProductIds, limitedPromos } = await resolveCartPricing(
    input.items.map((i) => ({ productId: i.productId, variantKey: i.variantKey ?? null, qty: i.qty })),
    input.promoCode,
    { phone: input.phone, linkPromoId: visit?.promoId }
  );
  const linkOnlyApplied = !!visit?.promoId && result.appliedPromos.some((p) => p.id === visit.promoId);

  if (validItems.length === 0) return { ok: false, error: "validation.unavailable" };

  // Сумма изменилась с момента показа (акция закончилась, номер уже участвовал,
  // поменялись цены) — покупатель должен увидеть новую сумму до оформления
  if (input.expectedTotal != null && Math.abs(input.expectedTotal - result.total) > 0.009) {
    return { ok: false, error: "validation.priceChanged", priceChanged: true };
  }

  // 18+: проверяем на сервере, клиентскую галочку нельзя обойти
  const hasRestricted = validItems.some((i) => isAgeRestricted(productMap.get(i.productId)!));
  if (hasRestricted && !input.ageConfirmed) {
    return { ok: false, error: "validation.ageRequired", fieldErrors: { ageConfirmed: "validation.ageRequired" } };
  }

  const settings = await prisma.settings.findUnique({ where: { id: "main" } });
  const minOrderAmount = settings ? toNumber(settings.minOrderAmount) : 0;
  if (result.subtotal < minOrderAmount) {
    return { ok: false, error: "validation.minOrder", errorValues: { amount: minOrderAmount } };
  }

  // Доставка: район обязателен, если в админке заведены районы
  let deliveryFee = 0;
  let zoneSnapshot: { id: string; cityName: string; zoneName: string } | null = null;
  // Заведение заказа: склад, с которого спишутся ингредиенты
  let locationId: string | null = null;
  if (input.fulfillment === "DELIVERY") {
    const activeZones = await prisma.deliveryZone.count({
      where: { isActive: true, city: { isActive: true } },
    });
    if (activeZones > 0) {
      const zone = input.zoneId
        ? await prisma.deliveryZone.findFirst({
            where: { id: input.zoneId, isActive: true, city: { isActive: true } },
            include: { city: true },
          })
        : null;
      if (!zone) {
        return { ok: false, error: "validation.zoneRequired", fieldErrors: { zoneId: "validation.zoneRequired" } };
      }
      deliveryFee = computeDeliveryFee(
        { fee: toNumber(zone.fee), freeFrom: zone.freeFrom != null ? toNumber(zone.freeFrom) : null },
        result.total
      );
      locationId = zone.locationId;
      zoneSnapshot = {
        id: zone.id,
        // В заказе сохраняем названия на русском — их читает оператор
        cityName: pickLocalized(zone.city.names, "ru", zone.city.slug),
        zoneName: pickLocalized(zone.names, "ru", "—"),
      };
    }
  }

  if (input.fulfillment === "PICKUP") {
    // Точка самовывоза: если работает больше одной — покупатель обязан выбрать
    const points = await prisma.location.findMany({ where: { isActive: true, pickupEnabled: true }, select: { id: true } });
    const chosen = points.find((p) => p.id === input.locationId);
    if (chosen) locationId = chosen.id;
    else if (points.length === 1) locationId = points[0].id;
    else if (points.length > 1) {
      return { ok: false, error: "validation.pickupRequired", fieldErrors: { pickupId: "validation.pickupRequired" } };
    }
  }

  const total = Math.max(result.total + deliveryFee, 0);

  const orderData = {
    publicToken: newOrderToken(),
    status: "PENDING_CONFIRMATION",
    fulfillment: input.fulfillment,
    paymentMethod: input.paymentMethod,
    locale,
    customerName: input.customerName,
    phone: input.phone,
    email: input.email || null,
    ...addressColumns(input.fulfillment === "DELIVERY" ? input : null),
    deliveryZoneId: zoneSnapshot?.id ?? null,
    location: locationId ? { connect: { id: locationId } } : undefined,
    deliveryCityName: zoneSnapshot?.cityName ?? null,
    deliveryZoneName: zoneSnapshot?.zoneName ?? null,
    comment: input.comment || null,
    ageConfirmed: hasRestricted && input.ageConfirmed,
    subtotal: result.subtotal,
    discountTotal: result.discountTotal,
    deliveryFee,
    total,
    appliedPromos: result.appliedPromos as unknown as Prisma.InputJsonValue,
    items: {
      create: result.items.map((item, index) => {
        const product = productMap.get(item.productId)!;
        const original = validItems[index];
        const variant = parseVariants(product.variants).find((v) => v.key === original.variantKey);
        const { values } = pickTranslation(product.translations, locale, ["name"] as const);
        return {
          productId: item.productId,
          nameSnapshot: values.name || product.slug,
          variantSnapshot: variant
            ? { key: variant.key, name: pickLocalized(variant.names, locale, variant.key) }
            : undefined,
          qty: item.qty,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        };
      }),
    },
    events: {
      create: { fromStatus: null, toStatus: "PENDING_CONFIRMATION" as const, actor: "CUSTOMER" as const },
    },
  } satisfies Prisma.OrderCreateInput;

  let order;
  try {
    order =
      limitedPromos.length > 0 || visit
        ? await prisma.$transaction(
            async (tx) => {
              // Акция с лимитом: проверка под блокировкой строки промо
              await lockAndCheckPromoLimits(tx, limitedPromos, input.phone);
              // Переход по ссылке: блокируем и гасим; уже погашен (вторая вкладка) — акция «только по ссылке» не положена
              const visitActive = visit ? await lockActiveVisit(tx, visit.id) : false;
              if (linkOnlyApplied && !visitActive) throw new PromoLimitError("used");
              const created = await tx.order.create({ data: orderData, include: { items: true } });
              if (visit && visitActive) await convertVisit(tx, visit.id, created.id);
              return created;
            },
            { maxWait: 10_000, timeout: 20_000 }
          )
        : await prisma.order.create({ data: orderData, include: { items: true } });
    if (visit) await clearVisitCookie();
  } catch (error) {
    if (error instanceof PromoLimitError) {
      return { ok: false, error: error.reason === "used" ? "validation.promoUsed" : "validation.promoLimit", priceChanged: true };
    }
    throw error;
  }

  await notifyNewOrder(order);

  return {
    ok: true,
    orderToken: order.publicToken,
    removedProducts: removedProductIds.length > 0,
  };
}
