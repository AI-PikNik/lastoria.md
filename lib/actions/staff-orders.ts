"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { newOrderToken } from "@/lib/order-token";
import { requireModule } from "@/lib/auth-guard";
import { resolveCartPricing } from "@/lib/cart-server";
import { fetchActivePromos, staffSelectablePromos } from "@/lib/pricing-data";
import { isAgeRestricted } from "@/lib/catalog";
import { computeDeliveryFee } from "@/lib/delivery";
import { toNumber } from "@/lib/format";
import { pickLocalized, pickTranslation } from "@/lib/i18n/translate";
import { parseVariants } from "@/lib/variants";
import { addressColumns, addressPartsOf, type AddressParts } from "@/lib/address";
import { normalizeMoldovanPhone } from "@/lib/phone";
import { flattenZodError, staffOrderSchema, type StaffOrderInput } from "@/lib/validation";
import { notifyNewOrder, orderNumber } from "@/lib/notifications";
import { audit } from "@/lib/audit";
import { syncOrderStock } from "@/lib/stock";
import { guestPhone } from "@/lib/staff-order-utils";
import { lockAndCheckPromoLimits, PromoLimitError } from "@/lib/promo-limits";
import type { Prisma } from "@/lib/generated/prisma/client";

type StaffItem = { productId: string; variantKey?: string | null; qty: number; isSlice?: boolean };

export interface StaffPricedLine {
  name: string;
  qty: number;
  isSlice: boolean;
  unitPrice: number;
  lineTotal: number;
}

export interface StaffPricing {
  lines: StaffPricedLine[];
  subtotal: number;
  discountTotal: number;
  total: number;
  promoNames: string[];
  /** Акции, не применённые из-за лимита: «Название — лимит исчерпан» */
  blockedNotes: string[];
  requiresAgeCheck: boolean;
  /** Позиции, которые больше нельзя продать (скрыты/удалены) */
  unavailable: number;
}

/**
 * Расчёт заказа из админки: целые товары — с теми же акциями, что на сайте
 * (включая позиции «только в зале»), куски пиццы — по цене куска, без акций.
 */
async function priceStaffItems(items: StaffItem[], staff: { role: string; promoIds: string[] }, phone?: string | null) {
  const whole = items.filter((i) => !i.isSlice);
  const slices = items.filter((i) => i.isSlice);

  const { productMap, validItems, result, removedProductIds, blocked, limitedPromos } = await resolveCartPricing(
    whole.map((i) => ({ productId: i.productId, variantKey: i.variantKey ?? null, qty: i.qty })),
    null,
    { staff, phone }
  );

  const sliceProducts = slices.length
    ? await prisma.product.findMany({
        where: { id: { in: slices.map((s) => s.productId) }, isActive: true, sellBySlice: true, slicePrice: { not: null } },
        include: { translations: true, category: true },
      })
    : [];
  const sliceMap = new Map(sliceProducts.map((p) => [p.id, p]));

  const wholeLines = result.items.map((item, index) => {
    const product = productMap.get(item.productId)!;
    const variant = parseVariants(product.variants).find((v) => v.key === validItems[index].variantKey);
    return {
      productId: product.id,
      name: pickTranslation(product.translations, "ru", ["name"] as const).values.name || product.slug,
      variant: variant ? { key: variant.key, name: pickLocalized(variant.names, "ru", variant.key) } : null,
      qty: item.qty,
      isSlice: false,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      ageRestricted: isAgeRestricted(product),
    };
  });

  let unavailable = removedProductIds.length;
  const sliceLines = slices.flatMap((s) => {
    const product = sliceMap.get(s.productId);
    if (!product || product.slicePrice == null) {
      unavailable += 1;
      return [];
    }
    const unitPrice = toNumber(product.slicePrice);
    return [
      {
        productId: product.id,
        name: pickTranslation(product.translations, "ru", ["name"] as const).values.name || product.slug,
        variant: null,
        qty: s.qty,
        isSlice: true,
        unitPrice,
        lineTotal: Math.round(unitPrice * s.qty * 100) / 100,
        ageRestricted: isAgeRestricted(product),
      },
    ];
  });

  const slicesTotal = sliceLines.reduce((sum, l) => sum + l.lineTotal, 0);
  const lines = [...wholeLines, ...sliceLines];
  return {
    lines,
    subtotal: Math.round((result.subtotal + slicesTotal) * 100) / 100,
    discountTotal: result.discountTotal,
    total: Math.round((result.total + slicesTotal) * 100) / 100,
    appliedPromos: result.appliedPromos,
    blockedNotes: blocked.map(({ promo, reason }) => `${promo.name} — ${reason === "used" ? "этот номер уже участвовал" : "лимит исчерпан"}`),
    limitedPromos,
    requiresAgeCheck: lines.some((l) => l.ageRestricted),
    unavailable,
  };
}

/** Предварительный расчёт для экрана «Новый заказ» */
export async function previewStaffOrder(items: StaffItem[], promoIds: string[] = [], rawPhone?: string | null): Promise<StaffPricing> {
  const me = await requireModule("orders", "EDIT");
  const priced = await priceStaffItems(
    Array.isArray(items) ? items.slice(0, 50) : [],
    { role: me.role, promoIds: Array.isArray(promoIds) ? promoIds.slice(0, 10).map(String) : [] },
    normalizeMoldovanPhone(String(rawPhone ?? ""))
  );
  return {
    lines: priced.lines.map((l) => ({
      name: l.variant ? `${l.name} (${l.variant.name})` : l.name,
      qty: l.qty,
      isSlice: l.isSlice,
      unitPrice: l.unitPrice,
      lineTotal: l.lineTotal,
    })),
    subtotal: priced.subtotal,
    discountTotal: priced.discountTotal,
    total: priced.total,
    promoNames: priced.appliedPromos.map((p) => p.name),
    blockedNotes: priced.blockedNotes,
    requiresAgeCheck: priced.requiresAgeCheck,
    unavailable: priced.unavailable,
  };
}

export interface KnownCustomer {
  name: string;
  address: AddressParts | null;
  zoneId: string | null;
  orders: number;
}

/** Клиент по телефону: имя и адрес из последнего заказа */
export async function findCustomerByPhone(rawPhone: string): Promise<KnownCustomer | null> {
  await requireModule("orders", "EDIT");
  const phone = normalizeMoldovanPhone(String(rawPhone ?? ""));
  if (!phone) return null;
  const [last, count] = await Promise.all([
    prisma.order.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } }),
    prisma.order.count({ where: { phone } }),
  ]);
  if (!last) return null;
  const lastDelivery =
    last.fulfillment === "DELIVERY"
      ? last
      : await prisma.order.findFirst({ where: { phone, fulfillment: "DELIVERY" }, orderBy: { createdAt: "desc" } });
  return {
    name: last.customerName,
    address: lastDelivery
      ? lastDelivery.addressStreet || lastDelivery.addressHouse
        ? addressPartsOf(lastDelivery)
        : { street: lastDelivery.address ?? "" }
      : null,
    zoneId: lastDelivery?.deliveryZoneId ?? null,
    orders: count,
  };
}

export type StaffOrderResult =
  | { ok: true; id: string; confirmed: boolean }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Создать заказ из админки (по телефону или в зале) */
export async function createStaffOrder(raw: StaffOrderInput): Promise<StaffOrderResult> {
  const staff = await requireModule("orders", "EDIT");
  const parsed = staffOrderSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Проверьте поля", fieldErrors: flattenZodError(parsed.error) };
  const input = parsed.data;

  // Куски пиццы продаются только в зале
  if (input.source !== "IN_STORE" && input.items.some((i) => i.isSlice)) {
    return { ok: false, error: "Куски пиццы продаются только в зале (источник «На месте»)" };
  }

  const phone = input.phone ? normalizeMoldovanPhone(input.phone)! : guestPhone();
  const priced = await priceStaffItems(input.items, { role: staff.role, promoIds: input.promoIds }, phone);
  if (priced.lines.length === 0) return { ok: false, error: "Товары недоступны — обновите страницу" };
  if (priced.unavailable > 0) return { ok: false, error: "Часть товаров недоступна — обновите страницу" };
  if (priced.requiresAgeCheck && !input.ageChecked) {
    return { ok: false, error: "В заказе алкоголь — отметьте «Возраст проверен»", fieldErrors: { ageChecked: "Подтвердите проверку возраста" } };
  }

  // Доставка: район и стоимость (можно указать вручную)
  let deliveryFee = 0;
  let zone: { id: string; cityName: string; zoneName: string } | null = null;
  if (input.fulfillment === "DELIVERY") {
    const row = input.zoneId
      ? await prisma.deliveryZone.findFirst({ where: { id: input.zoneId }, include: { city: true } })
      : null;
    const zonesExist = (await prisma.deliveryZone.count({ where: { isActive: true, city: { isActive: true } } })) > 0;
    if (!row && zonesExist) return { ok: false, error: "Выберите район доставки", fieldErrors: { zoneId: "Выберите район" } };
    if (row) {
      zone = { id: row.id, cityName: pickLocalized(row.city.names, "ru", row.city.slug), zoneName: pickLocalized(row.names, "ru", "—") };
      deliveryFee = computeDeliveryFee(
        { fee: toNumber(row.fee), freeFrom: row.freeFrom != null ? toNumber(row.freeFrom) : null },
        priced.total
      );
    }
    if (input.deliveryFee != null) deliveryFee = input.deliveryFee;
  }

  // Заведение: выбрано в форме → иначе заведение района доставки → иначе заведение сотрудника
  let locationId: string | null = null;
  if (input.locationId) {
    const loc = await prisma.location.findUnique({ where: { id: input.locationId }, select: { id: true } });
    if (!loc) return { ok: false, error: "Заведение не найдено — обновите страницу", fieldErrors: { locationId: "Выберите заведение" } };
    locationId = loc.id;
  } else if (input.fulfillment === "DELIVERY" && zone) {
    locationId = (await prisma.deliveryZone.findUnique({ where: { id: zone.id }, select: { locationId: true } }))?.locationId ?? null;
  }
  if (!locationId) {
    locationId = (await prisma.user.findUnique({ where: { id: staff.id }, select: { locationId: true } }))?.locationId ?? null;
  }

  const customerName = (input.customerName ?? "").trim() || "Гость в зале";
  const confirmed = input.confirm;
  const now = new Date();
  const sourceNote = input.source === "PHONE" ? "по телефону" : "в зале";

  const orderData = {
    publicToken: newOrderToken(),
    status: confirmed ? "CONFIRMED" : "PENDING_CONFIRMATION",
    confirmedAt: confirmed ? now : null,
    fulfillment: input.fulfillment,
    paymentMethod: input.paymentMethod,
    locale: "ru",
    source: input.source,
    createdByName: staff.name,
    customerName,
    phone,
    ...addressColumns(input.fulfillment === "DELIVERY" ? input : null),
    deliveryZoneId: zone?.id ?? null,
    location: locationId ? { connect: { id: locationId } } : undefined,
    deliveryCityName: zone?.cityName ?? null,
    deliveryZoneName: zone?.zoneName ?? null,
    comment: input.comment || null,
    ageConfirmed: priced.requiresAgeCheck && input.ageChecked,
    subtotal: priced.subtotal,
    discountTotal: priced.discountTotal,
    deliveryFee,
    total: Math.max(priced.total + deliveryFee, 0),
    appliedPromos: priced.appliedPromos as unknown as Prisma.InputJsonValue,
    items: {
      create: priced.lines.map((l) => ({
        productId: l.productId,
        nameSnapshot: l.name,
        variantSnapshot: l.variant ?? undefined,
        isSlice: l.isSlice,
        qty: l.qty,
        unitPrice: l.unitPrice,
        lineTotal: l.lineTotal,
      })),
    },
    events: {
      create: [
        { fromStatus: null, toStatus: "PENDING_CONFIRMATION", actor: "ADMIN", note: `Оформлен ${sourceNote}: ${staff.name}`, createdAt: now },
        ...(confirmed
          ? [{ fromStatus: "PENDING_CONFIRMATION" as const, toStatus: "CONFIRMED" as const, actor: "ADMIN" as const, note: `Подтверждён при оформлении: ${staff.name}`, createdAt: new Date(now.getTime() + 1) }]
          : []),
      ],
    },
  } satisfies Prisma.OrderCreateInput;

  let order;
  try {
    order =
      priced.limitedPromos.length > 0
        ? // Акция с лимитом: проверка и создание под блокировкой строки промо
          await prisma.$transaction(
            async (tx) => {
              await lockAndCheckPromoLimits(tx, priced.limitedPromos, phone);
              return tx.order.create({ data: orderData, include: { items: true } });
            },
            { maxWait: 10_000, timeout: 20_000 }
          )
        : await prisma.order.create({ data: orderData, include: { items: true } });
  } catch (error) {
    if (error instanceof PromoLimitError) {
      return {
        ok: false,
        error: error.reason === "used" ? "Этот номер уже воспользовался акцией — обновите расчёт" : "Лимит акции исчерпан — обновите расчёт",
      };
    }
    throw error;
  }

  if (confirmed) await syncOrderStock(order.id, staff.name);
  await audit(staff, {
    section: "orders",
    action: "create",
    summary: `Оформлен заказ № ${orderNumber(order)} ${sourceNote} на ${toNumber(order.total)} MDL${
      priced.discountTotal > 0 ? ` (скидка ${priced.discountTotal} MDL: ${priced.appliedPromos.map((p) => p.name).join(", ")})` : ""
    }${confirmed ? ", сразу подтверждён" : ""}`,
    entityId: order.id,
  });
  await notifyNewOrder(order);
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  return { ok: true, id: order.id, confirmed };
}

export interface StaffPromoOption {
  id: string;
  name: string;
  /** «−10 %», «−50 MDL», «цена 99 MDL» + на что и условия */
  description: string;
  stackable: boolean;
}

/** Скидки, которые этот сотрудник может выбрать в «Новом заказе» */
export async function getStaffPromoOptions(): Promise<StaffPromoOption[]> {
  const me = await requireModule("orders", "EDIT");
  const promos = staffSelectablePromos(await fetchActivePromos(), me.role);
  const scopeLabel: Record<string, string> = { CART: "на весь заказ", PRODUCT: "на товары", CATEGORY: "на группы", PRODUCT_TYPE: "на тип товаров" };
  return promos.map((p) => ({
    id: p.id,
    name: p.name,
    description: [
      p.type === "PERCENT"
        ? `−${p.value} %`
        : p.type === "FIXED"
          ? `−${p.value} MDL`
          : p.type === "BUNDLE"
            ? `комплект${p.bundleQty ? ` из ${p.bundleQty} шт.` : ""} за ${p.value} MDL`
            : `цена ${p.value} MDL`,
      scopeLabel[p.scope] ?? "",
      p.minOrderAmount ? `от ${p.minOrderAmount} MDL` : "",
      p.code ? `код ${p.code}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    stackable: p.stackable,
  }));
}
