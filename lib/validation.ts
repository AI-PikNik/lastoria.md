import { z } from "zod";
import { LOCALES } from "@/lib/i18n/locales";
import { isValidMoldovanPhone, normalizeMoldovanPhone } from "@/lib/phone";
import { LINK_SLUG_RE } from "@/lib/promo-link";

export const localeSchema = z.enum(LOCALES);
export const categoryKindSchema = z.enum(["PIZZA", "DRINK", "ALCOHOL", "OTHER", "CUSTOM"]);
export const promoTypeSchema = z.enum(["PERCENT", "FIXED", "PRODUCT_OVERRIDE", "BUNDLE"]);
export const promoScopeSchema = z.enum(["PRODUCT", "CATEGORY", "PRODUCT_TYPE", "CART"]);
export const fulfillmentSchema = z.enum(["DELIVERY", "PICKUP"]);
export const paymentMethodSchema = z.enum(["CASH", "CARD_ON_DELIVERY"]);
export const orderStatusSchema = z.enum([
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "CANCELLED",
]);

const slugSchema = z
  .string()
  .trim()
  .min(2, "Slug должен быть не короче 2 символов")
  .max(120)
  .regex(/^[a-z0-9-]+$/, "Slug: только латиница в нижнем регистре, цифры и дефис");

const text = (max: number) => z.string().trim().max(max).optional().default("");

/**
 * Ссылка на картинку: загруженный файл (/uploads/…) или https-адрес
 * (хранилище S3/CDN). Другие схемы (javascript:, data: и т. п.) не принимаются.
 */
export const MEDIA_URL_RE = /^(\/uploads\/[A-Za-z0-9._\/-]+|https:\/\/[^\s"'<>\\]+)$/;
const mediaUrl = z.string().trim().max(500).regex(MEDIA_URL_RE, "Ссылка на картинку: загруженный файл или адрес https://");
const optionalMediaUrl = z.preprocess((v) => (v === "" ? null : v), mediaUrl.nullable().optional());

/** Карта значений на 4 языках: { ro, ru, en, it } */
export const localizedTextSchema = (max = 300) =>
  z.object({ ro: text(max), ru: text(max), en: text(max), it: text(max) });

function hasAnyValue(map: Record<string, string | undefined>) {
  return Object.values(map).some((v) => (v ?? "").trim().length > 0);
}

/* ─────────────── Товары ─────────────── */

export const productTranslationSchema = z.object({
  name: text(200),
  shortDescription: text(500),
  description: text(20000),
  ingredientsText: text(2000),
  seoTitle: text(200),
  seoDescription: text(500),
  seoKeywords: text(300),
  shortAnswer: text(1500),
  imageAlt: text(300),
});

export type ProductTranslationInput = z.infer<typeof productTranslationSchema>;

const variantSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Ключ варианта: латиница, цифры, дефис"),
  priceDelta: z.coerce.number().min(-100000).max(100000),
  names: localizedTextSchema(100),
});

export const productSchema = z
  .object({
    slug: slugSchema,
    categoryId: z.string().min(1, "Выберите группу"),
    price: z.coerce.number().positive("Цена должна быть больше нуля"),
    oldPrice: z.coerce.number().positive().nullable().optional(),
    isAlcohol: z.boolean().default(false),
    isVegetarian: z.boolean().default(false),
    isSpicy: z.boolean().default(false),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    /** false — только через админку (в зале), на сайте не виден */
    showOnSite: z.boolean().default(true),
    /** Показывать на сайте без учёта склада (нет рецепта или остатков) */
    forceShowOnSite: z.boolean().default(false),
    /** Пицца кусками — только в зале */
    sellBySlice: z.boolean().default(false),
    sliceCount: z.coerce.number().int().min(2, "Кусков — от 2").max(16, "Кусков — не больше 16").nullable().optional(),
    slicePrice: z.coerce.number().positive("Цена куска должна быть больше нуля").nullable().optional(),
    sku: text(100),
    sortOrder: z.coerce.number().int().default(0),
    /** Фото по порядку: первое — главное */
    images: z.array(mediaUrl).max(20).default([]),
    ogImageUrl: optionalMediaUrl,
    variants: z.array(variantSchema).max(20).default([]),
    translations: z.object({
      ro: productTranslationSchema,
      ru: productTranslationSchema,
      en: productTranslationSchema,
      it: productTranslationSchema,
    }),
  })
  .refine((d) => !d.sellBySlice || (d.sliceCount != null && d.slicePrice != null), {
    message: "Для продажи кусками укажите число кусков и цену куска",
    path: ["slicePrice"],
  })
  .refine((d) => LOCALES.some((l) => d.translations[l].name.length >= 2), {
    message: "Укажите название хотя бы на одном языке (лучше — на румынском)",
    path: ["translations"],
  })
  .refine((d) => new Set(d.variants.map((v) => v.key)).size === d.variants.length, {
    message: "Ключи вариантов должны быть уникальными",
    path: ["variants"],
  });

export type ProductInput = z.infer<typeof productSchema>;

/* ─────────────── Группы ─────────────── */

export const categoryTranslationSchema = z.object({
  name: text(200),
  description: text(2000),
  seoTitle: text(200),
  seoDescription: text(500),
});

export const categorySchema = z
  .object({
    slug: slugSchema,
    kind: categoryKindSchema.default("CUSTOM"),
    /** Название своей группы для аналитики (только для kind = CUSTOM) */
    analyticsLabel: z
      .string()
      .trim()
      .max(60, "Не длиннее 60 символов")
      .optional()
      .transform((v) => v || null),
    requiresAgeConfirm: z.boolean().default(false),
    isActive: z.boolean().default(true),
    showOnHome: z.boolean().default(true),
    imageUrl: optionalMediaUrl,
    translations: z.object({
      ro: categoryTranslationSchema,
      ru: categoryTranslationSchema,
      en: categoryTranslationSchema,
      it: categoryTranslationSchema,
    }),
  })
  .refine((d) => LOCALES.some((l) => d.translations[l].name.length >= 2), {
    message: "Укажите название группы хотя бы на одном языке",
    path: ["translations"],
  });

export type CategoryInput = z.infer<typeof categorySchema>;

/* ─────────────── Промо ─────────────── */

export const promoSchema = z
  .object({
    name: z.string().trim().min(2, "Внутреннее название — минимум 2 символа").max(200),
    publicNames: localizedTextSchema(200),
    code: z
      .string()
      .trim()
      .max(50)
      .regex(/^[A-Za-z0-9_-]*$/, "Промокод: латиница, цифры, дефис и подчёркивание")
      .optional()
      .default(""),
    type: promoTypeSchema,
    value: z.coerce.number().positive("Значение должно быть больше нуля"),
    scope: promoScopeSchema,
    targetIds: z.array(z.string()).default([]),
    /** Комплект: сколько штук из выбранных; пусто — все выбранные товары по 1 шт */
    bundleQty: z.coerce.number().int("Целое число").min(2, "Комплект — от 2 штук").max(50).nullable().optional(),
    minOrderAmount: z.coerce.number().positive().nullable().optional(),
    startsAt: z.coerce.date({ error: "Укажите дату начала" }),
    endsAt: z.coerce.date({ error: "Укажите дату окончания" }),
    isActive: z.boolean().default(true),
    stackable: z.boolean().default(false),
    channel: z.enum(["ALL", "SITE", "STAFF"]).default("ALL"),
    staffRoles: z.array(z.enum(["ADMIN", "HALL_MANAGER", "MANAGER"])).max(3).default(["ADMIN", "HALL_MANAGER", "MANAGER"]),
    maxUses: z.coerce.number().int("Лимит — целое число").min(1, "Лимит — от 1").max(1_000_000).nullable().optional(),
    onePerPhone: z.boolean().default(false),
    linkOnly: z.boolean().default(false),
    /** Раздел «Акции» на сайте: показ не влияет на работу скидки */
    showOnSite: z.boolean().default(false),
    descriptions: localizedTextSchema(1000).default({ ro: "", ru: "", en: "", it: "" }),
    imageUrl: optionalMediaUrl,
  })
  .refine((data) => data.endsAt > data.startsAt, {
    message: "Дата окончания должна быть позже даты начала",
    path: ["endsAt"],
  })
  .refine((data) => data.scope === "CART" || data.targetIds.length > 0, {
    message: "Укажите хотя бы одну цель промо",
    path: ["targetIds"],
  })
  .refine((data) => data.type !== "BUNDLE" || data.scope !== "CART", {
    message: "Для комплекта выберите товары, группы или тип товаров",
    path: ["scope"],
  })
  .refine((data) => data.type !== "BUNDLE" || data.bundleQty != null || (data.scope === "PRODUCT" && data.targetIds.length >= 2), {
    message: "Комплект «все выбранные товары» — выберите хотя бы 2 товара, или укажите «любые N штук»",
    path: ["targetIds"],
  })
  .refine((data) => data.type !== "PERCENT" || data.value <= 100, {
    message: "Процент скидки не может быть больше 100",
    path: ["value"],
  })
  .refine((data) => !data.linkOnly || !!data.code, {
    message: "Для акции «только по ссылке» укажите промокод — он подставится из ссылки",
    path: ["code"],
  })
  .refine((data) => !data.linkOnly || data.channel !== "STAFF", {
    message: "Акция «только по ссылке» должна действовать на сайте",
    path: ["linkOnly"],
  })
  .refine((data) => !data.showOnSite || (data.channel !== "STAFF" && !data.linkOnly), {
    message: "В разделе «Акции» можно показать только акцию, которая действует на сайте и не только по ссылке",
    path: ["showOnSite"],
  });

export type PromoInput = z.infer<typeof promoSchema>;

/* ─────────────── Рекламные ссылки и QR ─────────────── */

const utmPart = z
  .string()
  .trim()
  .toLowerCase()
  .max(50)
  .regex(/^[a-z0-9_.-]*$/, "Только латиница, цифры, точка, дефис и подчёркивание");

export const promoLinkSchema = z
  .object({
    name: z.string().trim().min(2, "Название — минимум 2 символа").max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(LINK_SLUG_RE, "Имя ссылки: латиница, цифры и дефис, до 40 символов (например insta-dec)"),
    target: z.enum(["HOME", "MENU", "CATEGORY", "PRODUCT"]).default("MENU"),
    targetId: z.string().trim().max(100).optional().transform((v) => v || null),
    locale: z.enum(["", "ro", "ru", "en", "it"]).default("").transform((v) => v || null),
    promoId: z.string().trim().max(100).optional().transform((v) => v || null),
    utmSource: utmPart.min(1, "Укажите источник, например instagram или qr"),
    utmMedium: utmPart.min(1, "Укажите тип, например social, paid или offline"),
    utmCampaign: utmPart.optional().transform((v) => v || null),
    isActive: z.boolean().default(true),
  })
  .refine((d) => (d.target !== "CATEGORY" && d.target !== "PRODUCT") || !!d.targetId, {
    message: "Выберите, куда ведёт ссылка",
    path: ["targetId"],
  });

export type PromoLinkInput = z.infer<typeof promoLinkSchema>;

/* ─────────────── Доставка ─────────────── */

export const deliveryCitySchema = z
  .object({
    slug: slugSchema,
    names: localizedTextSchema(120),
    isActive: z.boolean().default(true),
  })
  .refine((d) => hasAnyValue(d.names), { message: "Укажите название города", path: ["names"] });

export const deliveryZoneSchema = z
  .object({
    cityId: z.string().min(1),
    names: localizedTextSchema(120),
    fee: z.coerce.number().min(0, "Стоимость не может быть отрицательной"),
    freeFrom: z.coerce.number().positive().nullable().optional(),
    isActive: z.boolean().default(true),
    /** Заведение, которое доставляет в район: "" — основное, не передано — не менять */
    locationId: z.string().trim().max(100).optional(),
  })
  .refine((d) => hasAnyValue(d.names), { message: "Укажите название района", path: ["names"] });

/* ─────────────── Настройки ─────────────── */

/** Номер темы в группе Telegram с темами; пусто — общая лента */
const telegramThreadSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{1,10}$/.test(v) && Number(v) > 0), "Номер темы — целое число (бот пишет его по команде /chatid)")
  .optional()
  .default("");

export const settingsSchema = z.object({
  restaurantName: z.string().trim().min(1, "Укажите название").max(120),
  restaurantPhone: z.string().trim().min(5, "Укажите телефон").max(40),
  restaurantAddress: z.string().trim().min(1, "Укажите адрес").max(300),
  restaurantEmail: z.string().trim().email("Неверный email").optional().or(z.literal("")),
  workingHours: localizedTextSchema(200),
  minOrderAmount: z.coerce.number().min(0),
  /** Часы приёма заказов — проверяются в parseOrderHours */
  orderHours: z.unknown().optional(),
  /** Подвал сайта — проверяется в parseFooterLayout */
  footerLayout: z.unknown().optional(),
  seoTitles: localizedTextSchema(200),
  seoDescriptions: localizedTextSchema(500),
  shortAnswers: localizedTextSchema(1500),
  telegramChatId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^-?\d{4,20}$/.test(v), "Chat ID — число (у групп начинается с «-100»)")
    .optional()
    .or(z.literal("")),
  telegramThreadId: telegramThreadSchema,
  telegramStockThreadId: telegramThreadSchema,
  logoUrl: optionalMediaUrl,
  faviconUrl: optionalMediaUrl,
  faviconSmallUrl: optionalMediaUrl,
  heroImageUrl: optionalMediaUrl,
  geoLat: z.coerce.number().min(-90).max(90).nullable().optional(),
  geoLng: z.coerce.number().min(-180).max(180).nullable().optional(),
  cookieBannerEnabled: z.boolean().default(true),
  ageGateOnEnter: z.boolean().default(false),
  homeShowShortAnswer: z.boolean().default(false),
  homeShowStory: z.boolean().default(false),
  homeShowInfo: z.boolean().default(true),
  receiptWidth: z.coerce.number().refine((v) => v === 58 || v === 80, "58 или 80 мм").default(80),
  receiptFooter: z.string().trim().max(200).optional().or(z.literal("")),
  receiptClientCopy: z.boolean().default(true),
  receiptShiftMm: z.coerce.number().min(0, "От 0 до 8 мм").max(8, "От 0 до 8 мм").default(0),
  copyright: localizedTextSchema(300),
  analyticsId: z
    .string()
    .trim()
    .max(40)
    .regex(/^(G-[A-Z0-9]+)?$/, "ID Google Analytics вида G-XXXXXXX")
    .optional()
    .or(z.literal("")),
  returnPolicy: z.enum(["NONE", "NOT_PERMITTED"]).default("NONE"),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

/* ─────────────── Оформление заказа (публичная часть) ─────────────── */
// Сообщения об ошибках — ключи словаря messages/*.json, их переводит клиент.

const cartItemSchema = z.object({
  productId: z.string().min(1),
  variantKey: z.string().max(40).optional().nullable(),
  qty: z.coerce.number().int().positive().max(50),
});

/** Части адреса доставки (улица и дом обязательны — проверка ниже, только для доставки) */
const addressPartsShape = {
  street: z.string().trim().max(150).optional().or(z.literal("")),
  house: z.string().trim().max(20).optional().or(z.literal("")),
  apartment: z.string().trim().max(20).optional().or(z.literal("")),
  entrance: z.string().trim().max(20).optional().or(z.literal("")),
  floor: z.string().trim().max(10).optional().or(z.literal("")),
  intercom: z.string().trim().max(30).optional().or(z.literal("")),
};

type WithAddress = { fulfillment: string; street?: string; house?: string };

/** Для доставки: улица (от 2 символов) и дом обязательны */
function refineAddress<T extends z.ZodType<WithAddress>>(schema: T, messages: { street: string; house: string }) {
  return schema.superRefine((data, ctx) => {
    if (data.fulfillment !== "DELIVERY") return;
    if ((data.street ?? "").trim().length < 2) ctx.addIssue({ code: "custom", message: messages.street, path: ["street"] });
    if ((data.house ?? "").trim().length < 1) ctx.addIssue({ code: "custom", message: messages.house, path: ["house"] });
  });
}

export const checkoutSchema = refineAddress(
  z.object({
    locale: localeSchema.default("ro"),
    customerName: z.string().trim().min(2, "validation.nameRequired").max(200),
    phone: z
      .string()
      .trim()
      .refine(isValidMoldovanPhone, "validation.phoneInvalid")
      .transform((value) => normalizeMoldovanPhone(value)!),
    email: z.string().trim().email("validation.emailInvalid").optional().or(z.literal("")),
    fulfillment: fulfillmentSchema,
    zoneId: z.string().max(100).optional().or(z.literal("")),
    /** Заведение: точка самовывоза (сайт) или «Заведение» в «Новом заказе» */
    locationId: z.string().max(100).optional().or(z.literal("")),
    ...addressPartsShape,
    comment: z.string().trim().max(1000).optional().or(z.literal("")),
    paymentMethod: paymentMethodSchema.default("CASH"),
    ageConfirmed: z.boolean().optional().default(false),
    promoCode: z.string().trim().max(50).optional().or(z.literal("")),
    /** Сумма товаров, которую видел покупатель: если на сервере вышла другая — заказ не оформляется */
    expectedTotal: z.number().finite().min(0).max(10_000_000).optional(),
    items: z.array(cartItemSchema).min(1, "validation.cartEmpty").max(50),
  }),
  { street: "validation.streetRequired", house: "validation.houseRequired" }
);

export type CheckoutInput = z.input<typeof checkoutSchema>;

export const loginSchema = z.object({
  email: z.string().email("Неверный email"),
  password: z.string().min(1, "Введите пароль"),
});

export type LoginInput = z.infer<typeof loginSchema>;

/** Первая ошибка по каждому полю: { "translations": "…", "slug": "…" } */
export function flattenZodError(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    const top = issue.path[0]?.toString() ?? "form";
    if (!result[key]) result[key] = issue.message;
    if (!result[top]) result[top] = issue.message;
  }
  return result;
}

/* ─────────────── Сотрудники ─────────────── */

export const staffRoleSchema = z.enum(["ADMIN", "HALL_MANAGER", "MANAGER"]);

const PASSWORDS_DIFFER = "Пароли не совпадают";

export const userCreateSchema = z
  .object({
    name: z.string().trim().min(2, "Имя — минимум 2 символа").max(100),
    email: z.string().trim().toLowerCase().email("Неверный email"),
    role: staffRoleSchema,
    password: z.string().min(8, "Пароль — минимум 8 символов").max(200),
    passwordConfirm: z.string().max(200),
  })
  .refine((d) => d.password === d.passwordConfirm, { path: ["passwordConfirm"], message: PASSWORDS_DIFFER });

export const userUpdateSchema = z
  .object({
    name: z.string().trim().min(2, "Имя — минимум 2 символа").max(100),
    email: z.string().trim().toLowerCase().email("Неверный email"),
    role: staffRoleSchema,
    isActive: z.boolean(),
    /** Пусто — пароль не меняется */
    password: z.union([z.literal(""), z.string().min(8, "Пароль — минимум 8 символов").max(200)]).default(""),
    passwordConfirm: z.string().max(200).default(""),
  })
  .refine((d) => !d.password || d.password === d.passwordConfirm, { path: ["passwordConfirm"], message: PASSWORDS_DIFFER });

/** Очистка данных (только администратор) */
export const PURGE_PHRASE = "УДАЛИТЬ";
export const purgeSchema = z
  .object({
    orders: z.boolean(),
    customers: z.boolean(),
    staff: z.boolean(),
    phrase: z.string().trim(),
    password: z.string().min(1, "Введите свой пароль").max(200),
  })
  .refine((d) => d.orders || d.customers || d.staff, { path: ["form"], message: "Отметьте, что удалить" })
  .refine((d) => d.phrase.toUpperCase() === PURGE_PHRASE, { path: ["phrase"], message: `Впишите слово ${PURGE_PHRASE}` });

/* ─────────────── Редактирование заказа (админка) ─────────────── */

export const orderEditSchema = refineAddress(
  z.object({
  customerName: z.string().trim().min(2, "Имя — минимум 2 символа").max(200),
  /** Пусто — у заказа в зале без телефона телефон не меняется */
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidMoldovanPhone(v), "Телефон: +373XXXXXXXX или 0XXXXXXXX")
    .transform((value) => (value === "" ? "" : normalizeMoldovanPhone(value)!)),
  email: z.string().trim().email("Неверный email").optional().or(z.literal("")),
  fulfillment: fulfillmentSchema,
  ...addressPartsShape,
  comment: z.string().trim().max(1000).optional().or(z.literal("")),
  paymentMethod: paymentMethodSchema,
  deliveryFee: z.coerce.number().min(0).max(100000),
  note: z.string().trim().max(500).optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        id: z.string().optional().nullable(),
        productId: z.string().optional().nullable(),
        variantKey: z.string().max(40).optional().nullable(),
        /** Куски пиццы (только в зале) */
        isSlice: z.boolean().optional().default(false),
        qty: z.coerce.number().int().min(1).max(50),
      })
    )
    .min(1, "В заказе должна остаться хотя бы одна позиция")
    .max(50),
  }),
  { street: "Укажите улицу", house: "Укажите номер дома" }
);

/* ─────────────── Клиенты (админка) ─────────────── */

export const customerEditSchema = z.object({
  customerName: z.string().trim().min(2, "Имя — минимум 2 символа").max(200),
  phone: z
    .string()
    .trim()
    .refine(isValidMoldovanPhone, "Телефон: +373XXXXXXXX или 0XXXXXXXX")
    .transform((value) => normalizeMoldovanPhone(value)!),
  email: z.string().trim().email("Неверный email").optional().or(z.literal("")),
});

/* ─────────────── Вопросы-ответы и заведения ─────────────── */

export const faqItemSchema = z
  .object({
    question: localizedTextSchema(300),
    answer: localizedTextSchema(2000),
    isActive: z.boolean().default(true),
  })
  .refine((d) => hasAnyValue(d.question), { message: "Напишите вопрос хотя бы на одном языке", path: ["question"] })
  .refine((d) => hasAnyValue(d.answer), { message: "Напишите ответ хотя бы на одном языке", path: ["answer"] });

export const locationSchema = z
  .object({
    name: localizedTextSchema(120),
    description: localizedTextSchema(3000),
    hours: localizedTextSchema(200),
    address: z.string().trim().max(300).default(""),
    phone: z.string().trim().max(40).optional().transform((v) => v || null),
    mapUrl: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((v) => v || null)
      .refine((v) => !v || /^https?:\/\//.test(v), "Ссылка должна начинаться с https://"),
    isActive: z.boolean().default(true),
    pickupEnabled: z.boolean().default(true),
  })
  .refine((d) => hasAnyValue(d.name), { message: "Укажите название заведения", path: ["name"] });

export const locationImageSchema = z.object({
  url: z.string().trim().min(1, "Загрузите фото").max(1000),
  caption: localizedTextSchema(200),
});

/* ─────────────── Новый заказ из админки (телефон / в зале) ─────────────── */

export const staffOrderItemSchema = z.object({
  productId: z.string().min(1).max(100),
  variantKey: z.string().max(40).optional().nullable(),
  qty: z.coerce.number().int().min(1).max(50),
  /** Куски пиццы — только в зале */
  isSlice: z.boolean().optional().default(false),
});

export const staffOrderSchema = refineAddress(
  z.object({
    source: z.enum(["PHONE", "IN_STORE"]),
    customerName: z.string().trim().max(200).optional().or(z.literal("")),
    phone: z.string().trim().max(30).optional().or(z.literal("")),
    fulfillment: fulfillmentSchema,
    zoneId: z.string().max(100).optional().or(z.literal("")),
    /** Заведение: точка самовывоза (сайт) или «Заведение» в «Новом заказе» */
    locationId: z.string().max(100).optional().or(z.literal("")),
    /** Пусто — по тарифу района */
    deliveryFee: z.coerce.number().min(0).max(100000).nullable().optional(),
    ...addressPartsShape,
    comment: z.string().trim().max(1000).optional().or(z.literal("")),
    paymentMethod: paymentMethodSchema.default("CASH"),
    /** Оператор проверил возраст (для алкоголя) */
    ageChecked: z.boolean().optional().default(false),
    /** Сразу подтвердить заказ */
    confirm: z.boolean().optional().default(true),
    items: z.array(staffOrderItemSchema).min(1, "Добавьте хотя бы один товар").max(50),
    /** Скидки, выбранные сотрудником (проверяются по роли на сервере) */
    promoIds: z.array(z.string().max(100)).max(10).optional().default([]),
  }),
  { street: "Укажите улицу", house: "Укажите номер дома" }
).superRefine((d, ctx) => {
  // Телефон и имя нужны для заказа по телефону и для доставки; в зале — по желанию
  const needContact = d.source === "PHONE" || d.fulfillment === "DELIVERY";
  const phone = d.phone ?? "";
  if (phone ? !isValidMoldovanPhone(phone) : needContact) {
    ctx.addIssue({ code: "custom", message: "Телефон: +373XXXXXXXX или 0XXXXXXXX", path: ["phone"] });
  }
  if (needContact && (d.customerName ?? "").trim().length < 2) {
    ctx.addIssue({ code: "custom", message: "Укажите имя клиента", path: ["customerName"] });
  }
});

export type StaffOrderInput = z.input<typeof staffOrderSchema>;

/* ─────────────── Личные уведомления сотрудника ─────────────── */

export const staffNotifySchema = z.object({
  telegramChatId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^-?\d{4,20}$/.test(v), "Chat ID — число (у групп начинается с «-»)")
    .optional()
    .default(""),
  notifyEmail: z.string().trim().toLowerCase().email("Неверный email").optional().or(z.literal("")),
  notifyNewOrders: z.boolean().default(false),
  notifyCancelled: z.boolean().default(false),
  notifyLowStock: z.boolean().default(false),
});

/* ─────────────── Склад ─────────────── */

/** Число со склада: «1,5» и «1.5» — одно и то же */
const stockNumber = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(",", ".").trim() : v),
  z.coerce.number({ message: "Введите число" }).min(0, "Не может быть отрицательным").max(1_000_000)
);

export const stockUnitSchema = z.enum(["KG", "G", "L", "ML", "PCS"]);

/** Смена единицы позиции: новая единица, множитель пересчёта количеств, причина */
export const stockUnitChangeSchema = z.object({
  unit: stockUnitSchema,
  factor: z.coerce.number().positive("Больше нуля").max(1_000_000),
  comment: z.string().trim().min(3, "Укажите причину — минимум 3 символа").max(300),
});

export const stockItemSchema = z.object({
  name: z.string().trim().min(2, "Название — минимум 2 символа").max(120),
  section: z.string().trim().max(60).optional().or(z.literal("")),
  unit: stockUnitSchema,
  minQuantity: z.union([z.literal(""), z.null(), stockNumber]).optional().transform((v) => (v === "" || v == null ? null : v)),
  /** Только при создании — начальный остаток (запишется как инвентаризация) */
  initialQuantity: z.union([z.literal(""), z.null(), stockNumber]).optional().transform((v) => (v === "" || v == null ? null : v)),
  isActive: z.boolean().default(true),
  note: z.string().trim().max(300).optional().or(z.literal("")),
  /** Код в учётной системе (1С) — для выгрузки */
  externalCode: z.string().trim().max(60).optional().or(z.literal("")),
});

export const stockAdjustSchema = z.object({
  type: z.enum(["RECEIPT", "WRITE_OFF", "INVENTORY"]),
  amount: stockNumber,
  comment: z.string().trim().max(300).optional().or(z.literal("")),
  /** Поставщик — для прихода */
  supplier: z.string().trim().max(120).transform((v) => v.replace(/\s+/g, " ")).optional(),
});

export const recipeSchema = z.object({
  /** null — для всех вариантов */
  variantKey: z.string().max(40).nullable(),
  lines: z
    .array(z.object({ stockItemId: z.string().min(1), quantity: stockNumber.refine((n) => n > 0, "Расход больше нуля") }))
    .max(40),
});
