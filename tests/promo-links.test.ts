import { describe, expect, it, vi } from "vitest";
import {
  chisinauToday,
  isBotUserAgent,
  LINK_SLUG_RE,
  linkRedirectPath,
  parseAcceptLanguage,
  pickLinkLocale,
} from "@/lib/promo-link";
import { isLimited, limitBlocks, remainingUses } from "@/lib/promo-limits-calc";
import { qrSvg } from "@/lib/qr";
import { promoLinkSchema, promoSchema } from "@/lib/validation";
import { AUDIT_SECTIONS, auditLink } from "@/lib/audit-labels";
import en from "@/messages/en.json";
import it_ from "@/messages/it.json";
import ro from "@/messages/ro.json";
import ru from "@/messages/ru.json";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));

describe("язык по рекламной ссылке", () => {
  it("разбирает Accept-Language по весу", () => {
    expect(parseAcceptLanguage("en-US,en;q=0.9,ru;q=0.8")).toEqual(["en", "en", "ru"]);
    expect(parseAcceptLanguage("ru;q=0.5, ro")).toEqual(["ro", "ru"]);
    expect(parseAcceptLanguage("mo-MD")).toEqual(["ro"]);
    expect(parseAcceptLanguage("*;q=0.1, de;q=0")).toEqual([]);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  it("местные языки важнее английского, иначе — первый поддерживаемый", () => {
    expect(pickLinkLocale({ acceptLanguage: "ru-RU,ru;q=0.9" })).toBe("ru");
    expect(pickLinkLocale({ acceptLanguage: "en-US,en;q=0.9,ru;q=0.8" })).toBe("ru");
    expect(pickLinkLocale({ acceptLanguage: "en-US,en;q=0.9,ro;q=0.5,ru;q=0.4" })).toBe("ro");
    expect(pickLinkLocale({ acceptLanguage: "it-IT,it;q=0.9,en;q=0.8" })).toBe("it");
    expect(pickLinkLocale({ acceptLanguage: "en-GB" })).toBe("en");
    expect(pickLinkLocale({ acceptLanguage: "de-DE,fr;q=0.9" })).toBe("ro");
    expect(pickLinkLocale({})).toBe("ro");
  });

  it("язык ссылки важнее сохранённого, сохранённый — важнее браузера", () => {
    expect(pickLinkLocale({ forced: "it", cookie: "ru", acceptLanguage: "ro" })).toBe("it");
    expect(pickLinkLocale({ cookie: "en", acceptLanguage: "ru" })).toBe("en");
    expect(pickLinkLocale({ forced: "xx", cookie: "zz", acceptLanguage: "ru" })).toBe("ru");
  });
});

describe("переход по ссылке", () => {
  const base = { utmSource: "qr", utmMedium: "offline", utmCampaign: "stol" };

  it("румынский без префикса, остальные — с префиксом языка", () => {
    expect(linkRedirectPath({ ...base, target: "MENU", locale: "ro" })).toBe(
      "/menu?utm_source=qr&utm_medium=offline&utm_campaign=stol"
    );
    expect(linkRedirectPath({ ...base, target: "HOME", locale: "ru", promoCode: "PIZZA20" })).toBe(
      "/ru?promo=PIZZA20&utm_source=qr&utm_medium=offline&utm_campaign=stol"
    );
  });

  it("группа и товар; без адреса цели — в меню", () => {
    expect(linkRedirectPath({ ...base, target: "CATEGORY", targetSlug: "pizza", locale: "en" })).toMatch(/^\/en\/menu\/group\/pizza\?/);
    expect(linkRedirectPath({ ...base, target: "PRODUCT", targetSlug: "margherita", locale: "ro" })).toMatch(/^\/menu\/margherita\?/);
    expect(linkRedirectPath({ ...base, target: "PRODUCT", targetSlug: null, locale: "it" })).toMatch(/^\/it\/menu\?/);
  });

  it("главная без параметров — «/»", () => {
    expect(linkRedirectPath({ target: "HOME", locale: "ro", utmSource: "", utmMedium: "", utmCampaign: "" })).toBe("/");
  });

  it("боты и превью соцсетей не считаются, люди — считаются", () => {
    expect(isBotUserAgent("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)")).toBe(true);
    expect(isBotUserAgent("TelegramBot (like TwitterBot)")).toBe(true);
    expect(isBotUserAgent("WhatsApp/2.23.20.0")).toBe(true);
    expect(isBotUserAgent("curl/8.5.0")).toBe(true);
    expect(isBotUserAgent("")).toBe(true);
    expect(
      isBotUserAgent("Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
    ).toBe(false);
    expect(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")
    ).toBe(false);
    // Встроенный браузер Instagram — это человек
    expect(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101")
    ).toBe(false);
  });

  it("сутки — по Кишинёву", () => {
    expect(chisinauToday(new Date("2026-12-10T22:30:00Z"))).toBe("2026-12-11");
    expect(chisinauToday(new Date("2026-12-10T21:30:00Z"))).toBe("2026-12-10");
  });

  it("имя ссылки: латиница, цифры, дефис", () => {
    expect(LINK_SLUG_RE.test("insta-dec")).toBe(true);
    expect(LINK_SLUG_RE.test("qr")).toBe(true);
    expect(LINK_SLUG_RE.test("-qr")).toBe(false);
    expect(LINK_SLUG_RE.test("qr-")).toBe(false);
    expect(LINK_SLUG_RE.test("Пицца")).toBe(false);
    expect(LINK_SLUG_RE.test("a".repeat(41))).toBe(false);
  });
});

describe("лимит акции", () => {
  const promos = [
    { id: "first100", maxUses: 100, onePerPhone: true },
    { id: "limit", maxUses: 2 },
    { id: "perPhone", onePerPhone: true },
    { id: "free" },
  ];

  it("ограниченные акции", () => {
    expect(promos.map(isLimited)).toEqual([true, true, true, false]);
  });

  it("101-й не получает скидку, а повторный заказ с того же номера — тоже", () => {
    const blocks = limitBlocks(promos, new Map([["first100", 100], ["limit", 1]]), new Set(["perPhone"]));
    expect(blocks.get("first100")).toBe("exhausted");
    expect(blocks.has("limit")).toBe(false);
    expect(blocks.get("perPhone")).toBe("used");
    expect(blocks.has("free")).toBe(false);
  });

  it("исчерпанный лимит важнее «уже участвовал»", () => {
    expect(limitBlocks([promos[0]], new Map([["first100", 120]]), new Set(["first100"])).get("first100")).toBe("exhausted");
  });

  it("99 заказов — место ещё есть", () => {
    expect(limitBlocks([promos[0]], new Map([["first100", 99]]), new Set()).size).toBe(0);
    expect(remainingUses(100, 99)).toBe(1);
    expect(remainingUses(100, 130)).toBe(0);
    expect(remainingUses(null, 5)).toBeNull();
  });

  it("форма промо: лимит — целое число от 1", () => {
    const base = {
      name: "Первые 100",
      publicNames: {},
      type: "PERCENT",
      value: 20,
      scope: "CART",
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-31T00:00:00Z",
    };
    expect(promoSchema.safeParse({ ...base, maxUses: "100", onePerPhone: true }).data?.maxUses).toBe(100);
    expect(promoSchema.safeParse({ ...base, maxUses: null }).data?.maxUses).toBeNull();
    expect(promoSchema.safeParse({ ...base, maxUses: "0" }).success).toBe(false);
    expect(promoSchema.safeParse({ ...base, maxUses: "2.5" }).success).toBe(false);
  });
});

describe("форма ссылки", () => {
  const base = { name: "Стол", slug: "Stol", utmSource: "QR", utmMedium: "offline" };

  it("имя и метки приводятся к нижнему регистру, язык «по браузеру» = null", () => {
    const parsed = promoLinkSchema.parse({ ...base, locale: "" });
    expect(parsed.slug).toBe("stol");
    expect(parsed.utmSource).toBe("qr");
    expect(parsed.locale).toBeNull();
    expect(parsed.target).toBe("MENU");
  });

  it("для группы и товара нужна цель", () => {
    expect(promoLinkSchema.safeParse({ ...base, target: "PRODUCT" }).success).toBe(false);
    expect(promoLinkSchema.safeParse({ ...base, target: "PRODUCT", targetId: "p1" }).success).toBe(true);
    expect(promoLinkSchema.safeParse({ ...base, utmSource: "insta gram" }).success).toBe(false);
  });

  it("журнал действий знает раздел ссылок", () => {
    expect(AUDIT_SECTIONS.links).toBe("Ссылки и QR");
    expect(auditLink("links", "update", "abc")).toBe("/admin/links/abc");
  });
});

describe("QR-код", () => {
  it("SVG с белым полем и квадратными модулями", () => {
    const svg = qrSvg("https://lastoria.md/go/qr");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('fill="#fff"');
    const size = Number(svg.match(/viewBox="0 0 (\d+) \1"/)?.[1]);
    // Короткий адрес при коррекции H — не больше версии 4 (33 модуля) + поле 4 модуля с каждой стороны
    expect(size).toBeLessThanOrEqual(41);
    expect((size - 8 - 17) % 4).toBe(0); // 17 + 4·версия модулей
    expect(svg).toMatch(/<path d="M4 4h1v1h-1z/); // угол поискового узора
  });
});

describe("тексты акции по ссылке есть на всех языках", () => {
  it("ключи совпадают", () => {
    for (const messages of [ro, ru, en, it_] as unknown as Record<string, Record<string, string>>[]) {
      expect(Object.keys(messages.promoLink).sort()).toEqual(["active", "close", "ended", "hint", "remaining", "used"]);
      for (const key of ["promoExhausted", "promoUsed"]) expect(messages.cart[key]).toContain("{name}");
      for (const key of ["priceChanged", "promoLimit", "promoUsed"]) expect(messages.validation[key]).toBeTruthy();
    }
  });

  it("плашка получает свои тексты на клиенте, /go/ не проходит через языковой proxy", () => {
    expect(readFileSync("app/[locale]/layout.tsx", "utf8")).toContain('"promoLink"');
    expect(readFileSync("proxy.ts", "utf8")).toContain("go/|");
    expect(readFileSync("app/robots.ts", "utf8")).toContain('"/go/"');
  });
});

describe("QR-код: дизайны", () => {
  it("квадратный по умолчанию — белое поле 4 модуля, без надписей", () => {
    const svg = qrSvg("https://lastoria.md/go/menu");
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 (\d+) \1"/);
    expect(svg).not.toContain("<text");
  });

  it("круглый с надписью и подписью: круг, узор, экранированный текст", () => {
    const svg = qrSvg("https://lastoria.md/go/menu", { style: "round", label: "scan me", caption: "La Storia <&>", color: "#7a1f1f" });
    expect(svg).toContain("<circle");
    expect(svg).toContain(">SCAN<");
    expect(svg).toContain(">ME<");
    expect(svg).toContain("La Storia &lt;&amp;&gt;");
    expect(svg).toContain('fill="#7a1f1f"');
    // Узор одинаков для одной и той же ссылки — код не «прыгает» при каждом открытии
    expect(qrSvg("https://lastoria.md/go/menu", { style: "round" })).toBe(qrSvg("https://lastoria.md/go/menu", { style: "round" }));
  });
});
