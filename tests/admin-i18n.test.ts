import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { collectKeys } from "../scripts/i18n-keys.mjs";
import { createAdminT, isAdminLocale } from "@/lib/admin-i18n/core";
import { EN } from "@/lib/admin-i18n/en";
import { FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { ROLE_LABELS } from "@/lib/roles";
import { guideAnchorFor, headingSlug } from "@/lib/guide";
import { DEFAULT_EFFECTS, chisinauMonthDay, inSeason, parseEffects, snowflakeCount } from "@/lib/effects";
import { discountBadge, showcaseBlockReason, showcaseEndReason, showcaseWhere } from "@/lib/promo-showcase-calc";
import { MEDIA_URL_RE, promoSchema } from "@/lib/validation";
import { buildCsp } from "@/lib/csp";
import { minDeliveryFee, productJsonLd } from "@/lib/seo";

describe("язык админки", () => {
  it("у каждой строки tt(\"…\") есть английский перевод", () => {
    const missing = [...(collectKeys() as Set<string>)].filter((k) => !(k in EN));
    expect(missing).toEqual([]);
  });

  it("подписи из справочников (статусы, роли, получение, оплата) переведены", () => {
    const labels = [ORDER_STATUS_LABELS, ROLE_LABELS, FULFILLMENT_LABELS, ORDER_SOURCE_LABELS, PAYMENT_METHOD_LABELS].flatMap((m) => Object.values(m));
    expect(labels.filter((l) => !(l in EN))).toEqual([]);
  });

  it("пункты меню переведены", () => {
    const src = readFileSync("components/admin/sidebar.tsx", "utf8");
    const navLabels = [...src.matchAll(/href: "\/admin[^"]*", label: "([^"]+)"/g)].map((m) => m[1]);
    expect(navLabels.length).toBeGreaterThan(15);
    expect(navLabels.filter((l) => !(l in EN))).toEqual([]);
  });

  it("подстановки и запасной русский текст", () => {
    const en = createAdminT("en", { "подтверждено {0}, ждут {1}": "{0} confirmed, {1} waiting" });
    expect(en("подтверждено {0}, ждут {1}", { 0: 3, 1: 1 })).toBe("3 confirmed, 1 waiting");
    expect(en("Нет перевода {0}", { 0: "x" })).toBe("Нет перевода x");
    const ru = createAdminT("ru", EN);
    expect(ru("Заказы")).toBe("Заказы");
    expect(createAdminT("en", EN)("Заказы")).toBe("Orders");
    expect(isAdminLocale("en")).toBe(true);
    expect(isAdminLocale("ro")).toBe(false);
  });

  it("в словаре нет пустых переводов", () => {
    expect(Object.entries(EN).filter(([, v]) => !v.trim())).toEqual([]);
  });
});

describe("встроенное руководство", () => {
  const anchors = (file: string) =>
    new Set(
      readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => /^#{1,4} /.test(l))
        .map((l) => headingSlug(l.replace(/^#+ /, ""))),
    );
  const ru = anchors("docs/user-guide.ru.md");
  const en = anchors("docs/user-guide.en.md");

  it("якоря как на GitHub", () => {
    expect(headingSlug("1.1. Вход и роли сотрудников")).toBe("11-вход-и-роли-сотрудников");
    expect(headingSlug("14.1. Акция «первые 100» в Instagram")).toBe("141-акция-первые-100-в-instagram");
    expect(headingSlug("9.1. Site appearance")).toBe("91-site-appearance");
  });

  it("кнопка «?» каждой страницы ведёт на существующий раздел обоих руководств", () => {
    const pages = ["/admin", "/admin/orders", "/admin/orders/new", "/admin/orders/abc", "/admin/customers", "/admin/products/new", "/admin/categories", "/admin/media", "/admin/stock", "/admin/promos", "/admin/links", "/admin/delivery", "/admin/pages", "/admin/faq", "/admin/locations", "/admin/translations", "/admin/settings", "/admin/appearance", "/admin/analytics", "/admin/export", "/admin/log", "/admin/users", "/admin/data", "/admin/profile"];
    for (const page of pages) {
      expect(ru.has(guideAnchorFor(page, "ru")), `${page} ru`).toBe(true);
      expect(en.has(guideAnchorFor(page, "en")), `${page} en`).toBe(true);
    }
    expect(guideAnchorFor("/admin/orders/new", "ru")).toBe("23-новый-заказ-по-телефону-или-в-зале");
    expect(guideAnchorFor("/admin/guide", "en")).toBe("");
  });
});

describe("оформление: снежинки", () => {
  it("битые настройки → значения по умолчанию", () => {
    expect(parseEffects(null)).toEqual(DEFAULT_EFFECTS);
    expect(parseEffects({ snow: { enabled: true, from: "13-01", to: "01-40", intensity: "x", mobile: "yes" } })).toEqual({
      snow: { ...DEFAULT_EFFECTS.snow, enabled: true },
    });
    expect(parseEffects({ snow: { enabled: true, from: "12-05", to: "01-10", intensity: "heavy", mobile: false } }).snow).toEqual({
      enabled: true,
      from: "12-05",
      to: "01-10",
      intensity: "heavy",
      mobile: false,
    });
  });

  it("период через Новый год и обычный период", () => {
    expect(inSeason("12-13", "12-01", "01-15")).toBe(true);
    expect(inSeason("01-15", "12-01", "01-15")).toBe(true);
    expect(inSeason("01-16", "12-01", "01-15")).toBe(false);
    expect(inSeason("11-30", "12-01", "01-15")).toBe(false);
    expect(inSeason("12-20", "12-10", "12-31")).toBe(true);
    expect(inSeason("01-02", "12-10", "12-31")).toBe(false);
  });

  it("дата по Кишинёву (полночь UTC+2)", () => {
    expect(chisinauMonthDay(new Date("2026-12-31T22:30:00Z"))).toBe("01-01");
    expect(chisinauMonthDay(new Date("2026-12-13T10:00:00Z"))).toBe("12-13");
  });

  it("число снежинок зависит от экрана и интенсивности", () => {
    expect(snowflakeCount("normal", 1280)).toBe(50);
    expect(snowflakeCount("heavy", 1280)).toBe(90);
    expect(snowflakeCount("light", 375)).toBe(Math.round(25 * 0.45));
    expect(snowflakeCount("normal", 4000)).toBe(75);
  });
});

describe("раздел «Акции» на сайте", () => {
  it("в раздел попадают начавшиеся акции сайта с флагом показа — и действующие, и завершённые", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const where = showcaseWhere(now);
    expect(where).toMatchObject({ showOnSite: true, linkOnly: false, channel: { not: "STAFF" } });
    expect(where.startsAt).toEqual({ lte: now });
    expect(where).not.toHaveProperty("endsAt");
    expect(where).not.toHaveProperty("isActive");
  });

  it("почему акция завершена: срок, лимит, выключена", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const later = new Date("2026-12-31T00:00:00Z");
    const earlier = new Date("2026-12-01T00:00:00Z");
    expect(showcaseEndReason({ isActive: true, endsAt: later }, null, now)).toBeNull();
    expect(showcaseEndReason({ isActive: true, endsAt: later }, 3, now)).toBeNull();
    expect(showcaseEndReason({ isActive: true, endsAt: earlier }, 3, now)).toBe("time");
    expect(showcaseEndReason({ isActive: true, endsAt: now }, null, now)).toBe("time");
    expect(showcaseEndReason({ isActive: true, endsAt: later }, 0, now)).toBe("limit");
    expect(showcaseEndReason({ isActive: false, endsAt: later }, null, now)).toBe("stopped");
  });

  it("акции «только админка» и «только по ссылке» показать нельзя", () => {
    expect(showcaseBlockReason({ channel: "ALL", linkOnly: false })).toBeNull();
    expect(showcaseBlockReason({ channel: "SITE", linkOnly: false })).toBeNull();
    expect(showcaseBlockReason({ channel: "STAFF", linkOnly: false })).toMatch(/только админка/);
    expect(showcaseBlockReason({ channel: "SITE", linkOnly: true })).toMatch(/только по рекламной ссылке/);
  });

  it("бейдж скидки", () => {
    const money = (v: number) => `${v} MDL`;
    expect(discountBadge("PERCENT", 20, money)).toBe("−20%");
    expect(discountBadge("PERCENT", 12.5, money)).toBe("−12.5%");
    expect(discountBadge("FIXED", 50, money)).toBe("−50 MDL");
    expect(discountBadge("PRODUCT_OVERRIDE", 99, money)).toBe("99 MDL");
  });

  it("форма акции: показ на сайте несовместим с «только по ссылке» и «только админка»", () => {
    const base = {
      name: "Тест",
      publicNames: {},
      type: "PERCENT",
      value: 10,
      scope: "CART",
      startsAt: "2026-12-01",
      endsAt: "2026-12-31",
      descriptions: { ru: "Описание" },
    };
    expect(promoSchema.safeParse({ ...base, showOnSite: true }).success).toBe(true);
    expect(promoSchema.safeParse({ ...base, showOnSite: true, channel: "STAFF" }).success).toBe(false);
    expect(promoSchema.safeParse({ ...base, showOnSite: true, linkOnly: true, code: "X1" }).success).toBe(false);
  });

  it("картинки — только загруженные файлы или https", () => {
    expect(MEDIA_URL_RE.test("/uploads/promos/a1.webp")).toBe(true);
    expect(MEDIA_URL_RE.test("https://cdn.example.com/a.png")).toBe(true);
    expect(MEDIA_URL_RE.test("javascript:alert(1)")).toBe(false);
    expect(MEDIA_URL_RE.test("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(MEDIA_URL_RE.test("http://example.com/a.png")).toBe(false);
    expect(MEDIA_URL_RE.test('/uploads/a.png" onerror="x')).toBe(false);
  });
});

describe("CSP", () => {
  const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

  it("разрешает свой сайт и Google Analytics, запрещает остальное", () => {
    const csp = buildCsp({ siteUrl: "https://lastoria.md" });
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "script-src")).toContain("https://www.googletagmanager.com");
    expect(directive(csp, "script-src")).not.toContain("unsafe-eval");
    expect(directive(csp, "connect-src")).toContain("https://*.google-analytics.com");
    expect(directive(csp, "connect-src")).toContain("https://*.analytics.google.com");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("фото из S3, режим разработки и http-адрес", () => {
    const csp = buildCsp({ dev: true, siteUrl: "http://localhost:3000", mediaUrl: "https://bucket.s3.eu-central-1.amazonaws.com/path" });
    expect(directive(csp, "img-src")).toContain("https://bucket.s3.eu-central-1.amazonaws.com");
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(directive(buildCsp({ mediaUrl: "javascript:alert(1)" }), "img-src")).not.toContain("javascript");
  });
});

describe("разметка товара для Google", () => {
  const base = { name: "Pizza", images: [], price: 100, slug: "pizza", category: "Pizza", inStock: true, brand: "La Storia" };

  it("доставка — из самого дешёвого района, без районов — нет", () => {
    expect(minDeliveryFee([{ zones: [{ fee: 30 }, { fee: 0 }] }, { zones: [{ fee: 50 }] }])).toBe(0);
    expect(minDeliveryFee([])).toBeNull();
    const ld = productJsonLd({ ...base, minDeliveryFee: 25 }, "ro") as { offers: Record<string, unknown> };
    expect(ld.offers.shippingDetails).toMatchObject({
      "@type": "OfferShippingDetails",
      shippingRate: { value: "25.00", currency: "MDL" },
      shippingDestination: { addressCountry: "MD" },
    });
    expect((productJsonLd(base, "ro") as { offers: Record<string, unknown> }).offers.shippingDetails).toBeUndefined();
  });

  it("политика возврата — только если указана в настройках; отзывов и рейтинга нет", () => {
    const none = productJsonLd({ ...base, returnPolicy: "NONE" }, "ro") as Record<string, unknown> & { offers: Record<string, unknown> };
    expect(none.offers.hasMerchantReturnPolicy).toBeUndefined();
    const notPermitted = productJsonLd({ ...base, returnPolicy: "NOT_PERMITTED" }, "ro") as { offers: Record<string, unknown> };
    expect(notPermitted.offers.hasMerchantReturnPolicy).toMatchObject({ returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted", applicableCountry: "MD" });
    expect(none).not.toHaveProperty("aggregateRating");
    expect(none).not.toHaveProperty("review");
  });
});
