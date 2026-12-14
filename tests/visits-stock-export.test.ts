import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { countryFlag, countryName, detectDevice, detectPlatform, extractClickId } from "@/lib/link-visit";
import { countryByIp } from "@/lib/geoip";
import { dbipUrl, isValidCountryDb, monthsToTry } from "@/lib/geoip-update";
import { needsStockApproval, parseApprovalTypes, suggestValues } from "@/lib/stock-calc";
import { encodeCp1251, encodeCsv, exportDateTime, parseEncoding, parseSeparator, toCsv } from "@/lib/export-csv";
import { parseExportPeriod, tableToJson } from "@/lib/export-data";
import { isCodeUsable, promosForCode } from "@/lib/pricing-data";
import { promoSchema, stockAdjustSchema, stockItemSchema } from "@/lib/validation";
import type { CartPricingPromoInput } from "@/lib/pricing";
import { AUDIT_SECTIONS } from "@/lib/audit-labels";

const UA = {
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101",
  facebook: "Mozilla/5.0 (Linux; Android 14; SM-A546B; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.50.67;]",
  tiktok: "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 trill_340204 BytedanceWebview/d8a21c6",
  android: "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  tablet: "Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
};

describe("уникальный переход по рекламной ссылке", () => {
  it("ID клика площадки: хранится только хэш, один и тот же клик — один ключ", () => {
    const a = extractClickId(new URLSearchParams("fbclid=IwAR3abcdefghijk&utm_source=x"));
    const b = extractClickId(new URLSearchParams("fbclid=IwAR3abcdefghijk"));
    expect(a?.platform).toBe("facebook");
    expect(a?.key).toMatch(/^[0-9a-f]{64}$/);
    expect(a?.key).not.toContain("IwAR3");
    expect(a?.key).toBe(b?.key);
    expect(extractClickId(new URLSearchParams("fbclid=IwAR3zzzzzzzzzzz"))?.key).not.toBe(a?.key);
    expect(extractClickId(new URLSearchParams("gclid=Cj0KCQiA1234567"))?.platform).toBe("google");
    expect(extractClickId(new URLSearchParams("ttclid=E.C.P.12345678"))?.platform).toBe("tiktok");
    expect(extractClickId(new URLSearchParams("fbclid=short"))).toBeNull();
    expect(extractClickId(new URLSearchParams(""))).toBeNull();
  });

  it("площадка: приложение → ID клика → сайт-источник → метка ссылки", () => {
    // Instagram ставит fbclid, но встроенный браузер выдаёт Instagram
    expect(detectPlatform({ userAgent: UA.instagram, clickPlatform: "facebook" })).toBe("instagram");
    expect(detectPlatform({ userAgent: UA.facebook })).toBe("facebook");
    expect(detectPlatform({ userAgent: UA.tiktok })).toBe("tiktok");
    expect(detectPlatform({ userAgent: UA.android, clickPlatform: "google" })).toBe("google");
    expect(detectPlatform({ userAgent: UA.android, referrer: "https://l.instagram.com/?u=x" })).toBe("instagram");
    expect(detectPlatform({ userAgent: UA.android, referrer: "https://t.me/lastoria" })).toBe("telegram");
    expect(detectPlatform({ userAgent: UA.android, referrer: "https://www.google.com/" })).toBe("google");
    expect(detectPlatform({ userAgent: UA.android, referrer: "https://example.org/blog" })).toBe("other");
    // Telegram открывает ссылку во внешнем браузере без признаков — площадку даёт метка ссылки
    expect(detectPlatform({ userAgent: UA.android, utmSource: "telegram" })).toBe("telegram");
    expect(detectPlatform({ userAgent: UA.android, utmSource: "qr" })).toBe("qr");
    expect(detectPlatform({ userAgent: UA.android, utmSource: "flyer" })).toBe("direct");
  });

  it("устройство и система", () => {
    expect(detectDevice(UA.android)).toEqual({ device: "mobile", os: "android" });
    expect(detectDevice(UA.tablet)).toEqual({ device: "tablet", os: "android" });
    expect(detectDevice(UA.ipad)).toEqual({ device: "tablet", os: "ios" });
    expect(detectDevice(UA.instagram)).toEqual({ device: "mobile", os: "ios" });
    expect(detectDevice(UA.windows)).toEqual({ device: "desktop", os: "windows" });
  });

  it("страна по IP из встроенной базы, сам IP не нужен дальше", () => {
    expect(countryByIp("8.8.8.8")).toBe("US");
    expect(countryByIp("89.28.0.1")).toBe("MD");
    expect(countryByIp("::ffff:89.28.0.1")).toBe("MD");
    expect(countryByIp("127.0.0.1")).toBeNull();
    expect(countryByIp("unknown")).toBeNull();
    expect(countryName("MD")).toBe("Молдова");
    expect(countryName(null)).toBe("Не определена");
    expect(countryFlag("md")).toBe("🇲🇩");
  });
});

describe("акция «только по ссылке»", () => {
  const base = { type: "PERCENT" as const, value: 10, scope: "CART" as const, targetIds: [], startsAt: new Date(0), endsAt: new Date(4e12), isActive: true, stackable: false };
  const promos: CartPricingPromoInput[] = [
    { ...base, id: "auto", name: "Авто" },
    { ...base, id: "code", name: "Код", code: "SUMMER" },
    { ...base, id: "link", name: "Ссылка", code: "INSTA20", linkOnly: true },
  ];

  it("введённый вручную код не включает акцию, активный переход — включает", () => {
    expect(promosForCode(promos, "INSTA20").map((p) => p.id)).toEqual(["auto"]);
    expect(promosForCode(promos, "insta20", "link").map((p) => p.id)).toEqual(["auto", "link"]);
    expect(promosForCode(promos, "", "link").map((p) => p.id)).toEqual(["auto", "link"]);
    expect(promosForCode(promos, "SUMMER").map((p) => p.id)).toEqual(["auto", "code"]);
    // Переход по ссылке с другой акцией эту не включает
    expect(promosForCode(promos, "INSTA20", "other").map((p) => p.id)).toEqual(["auto"]);
  });

  it("корзина пишет «код не найден», если перехода нет", () => {
    expect(isCodeUsable(promos, "INSTA20")).toBe(false);
    expect(isCodeUsable(promos, "INSTA20", "link")).toBe(true);
    expect(isCodeUsable(promos, "summer")).toBe(true);
  });

  it("форма: у такой акции обязателен промокод и сайт", () => {
    const form = { name: "Insta", publicNames: {}, type: "PERCENT", value: 20, scope: "CART", startsAt: "2026-12-01", endsAt: "2026-12-31" };
    expect(promoSchema.safeParse({ ...form, linkOnly: true }).success).toBe(false);
    expect(promoSchema.safeParse({ ...form, linkOnly: true, code: "INSTA20" }).success).toBe(true);
    expect(promoSchema.safeParse({ ...form, linkOnly: true, code: "INSTA20", channel: "STAFF" }).success).toBe(false);
  });
});

describe("склад: поставщики и ответственный", () => {
  it("подсказки поставщиков: недавние, по части слова, без дублей и уже введённого", () => {
    const values = ["Metro Cash & Carry", "Lactis", "metro cash & carry", "Fabrika Moloka", "Alimentarmarket"];
    expect(suggestValues("", values, 3)).toEqual(["Metro Cash & Carry", "Lactis", "Fabrika Moloka"]);
    expect(suggestValues("ma", values)).toEqual(["Alimentarmarket"]);
    expect(suggestValues("me", values)).toEqual(["Metro Cash & Carry", "Alimentarmarket"]);
    expect(suggestValues("lactis", values)).toEqual([]);
    expect(suggestValues("мол", ["Молочный двор", "Фабрика молока"])).toEqual(["Молочный двор", "Фабрика молока"]);
  });

  it("поставщик в приходе: пробелы схлопываются", () => {
    expect(stockAdjustSchema.parse({ type: "RECEIPT", amount: "5", supplier: "  Metro   Cash " }).supplier).toBe("Metro Cash");
    expect(stockItemSchema.parse({ name: "Моцарелла", unit: "KG", externalCode: "00-123" }).externalCode).toBe("00-123");
  });

  it("заявка нужна только неответственному и только для выбранных операций", () => {
    const policy = { responsibleIds: ["boss"], approvalTypes: parseApprovalTypes(["WRITE_OFF", "INVENTORY", "junk"]) };
    expect(policy.approvalTypes).toEqual(["WRITE_OFF", "INVENTORY"]);
    expect(needsStockApproval(policy, "manager", "WRITE_OFF")).toBe(true);
    expect(needsStockApproval(policy, "manager", "INVENTORY")).toBe(true);
    expect(needsStockApproval(policy, "manager", "RECEIPT")).toBe(false);
    expect(needsStockApproval(policy, "boss", "INVENTORY")).toBe(false);
    // Ответственный не назначен — всё как раньше, без заявок
    expect(needsStockApproval({ responsibleIds: [], approvalTypes: ["WRITE_OFF"] }, "manager", "WRITE_OFF")).toBe(false);
    expect(parseApprovalTypes("WRITE_OFF")).toEqual([]);
  });
});

describe("выгрузка для 1С", () => {
  it("CSV: «;» и десятичная запятая, кавычки, защита от формул", () => {
    const csv = toCsv(["Код", "Товар", "Сумма"], [["00-1", 'Пицца "Дьявола"; острая', 97.75], ["", "=HYPERLINK()", -5], [null, "-2 кг", 1.5]]);
    expect(csv).toBe('Код;Товар;Сумма\r\n00-1;"Пицца ""Дьявола""; острая";97,75\r\n;\'=HYPERLINK();-5\r\n;-2 кг;1,5\r\n');
    expect(toCsv(["a", "b"], [[1.25, "x,y"]], ",")).toBe('a,b\r\n1.25,"x,y"\r\n');
    expect(parseSeparator("tab")).toBe("\t");
    expect(parseSeparator(undefined)).toBe(";");
    expect(parseEncoding("cp1251")).toBe("cp1251");
  });

  it("UTF-8 с BOM, Windows-1251 с кириллицей и без румынской диакритики", () => {
    const utf = encodeCsv("Сыр", "utf8");
    expect([...utf.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect([...encodeCp1251("АяЁё№")]).toEqual([0xc0, 0xff, 0xa8, 0xb8, 0xb9]);
    expect(new TextDecoder("latin1").decode(encodeCp1251("Brânză și țuică"))).toBe("Branza si tuica");
    expect([...encodeCp1251("€—«»")]).toEqual([0x88, 0x97, 0xab, 0xbb]);
  });

  it("дата по Кишинёву, период включительно, не больше года", () => {
    expect(exportDateTime(new Date("2026-12-31T22:30:00Z"))).toBe("01.01.2027 00:30:00");
    const p = parseExportPeriod("2026-12-01", "2026-12-31")!;
    expect(p.from.toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-12-31T22:00:00.000Z");
    // Летнее время: сутки 29.03 короче, граница всё равно на полуночи Кишинёва
    expect(parseExportPeriod("2026-03-29", "2026-03-29")!.to.toISOString()).toBe("2026-03-29T21:00:00.000Z");
    expect(parseExportPeriod("2026-12-31", "2026-12-01")).toBeNull();
    expect(parseExportPeriod("2025-01-01", "2026-12-31")).toBeNull();
    expect(parseExportPeriod("bad", "2026-12-31")).toBeNull();
    const def = parseExportPeriod(null, null, new Date("2026-12-11T10:00:00Z"))!;
    expect(def.from.toISOString()).toBe("2026-11-30T22:00:00.000Z");
  });

  it("JSON — объекты с латинскими ключами", () => {
    expect(tableToJson({ header: ["Код", "Сумма"], keys: ["code", "total"], rows: [["A1", 10], ["", null]] })).toEqual([
      { code: "A1", total: 10 },
      { code: "", total: null },
    ]);
  });

  it("журнал знает раздел выгрузки", () => {
    expect(AUDIT_SECTIONS.export).toBe("Выгрузка в 1С");
  });
});

describe("0.16.1: /go без имени, плашка cookie, выбор размера", () => {
  const read = (f: string) => readFileSync(f, "utf8");

  it("/go без имени ведёт на главную, минуя языковой proxy", () => {
    expect(read("app/go/route.ts")).toContain('target: "HOME"');
    expect(read("proxy.ts")).toContain('pathname === "/go"');
  });

  it("плашка cookie есть в HTML сразу, у выбравших скрывается до загрузки скриптов", () => {
    const layout = read("app/[locale]/layout.tsx");
    expect(layout).toContain("has-consent");
    expect(layout).toContain("suppressHydrationWarning");
    expect(read("app/globals.css")).toMatch(/\.has-consent \[data-cookie-banner\][^}]*display: none/);
    expect(read("components/public/consent/cookie-banner.tsx")).toContain("consent !== undefined");
  });

  it("карточка товара: несколько размеров — выбор в панели, один — сразу в корзину", () => {
    const card = read("components/public/product-card.tsx");
    expect(card).toContain("cardVariants.length > 1");
    expect(card).toContain("<VariantPicker");
    expect(card).toContain("variantKey={product.cardVariants[0]?.key ?? null}");
  });
});

describe("выгрузка: защита от формул", () => {
  it("формулы со знаком минус, табуляцией и переводом строки экранируются, числа с единицей — нет", () => {
    const csv = toCsv(["A"], [["-2+3+cmd|' /C calc'!A0"], ["\t=1+1"], ["\r=1"], ["-1,25 кг"], ["-5"]]);
    expect(csv).toBe("A\r\n'-2+3+cmd|' /C calc'!A0\r\n'\t=1+1\r\n\"'\r=1\"\r\n-1,25 кг\r\n-5\r\n");
  });
});

describe("база «страна по IP»: автообновление", () => {
  it("пробует текущий и прошлый месяц, адрес DB-IP Lite", () => {
    expect(monthsToTry(new Date("2026-12-14T10:00:00Z"))).toEqual(["2026-12", "2026-11"]);
    expect(monthsToTry(new Date("2027-01-01T00:30:00Z"))).toEqual(["2027-01", "2026-12"]);
    expect(dbipUrl("2026-12")).toBe("https://download.db-ip.com/free/dbip-country-lite-2026-12.mmdb.gz");
  });

  it("проверка файла: встроенная база проходит, мусор — нет", () => {
    const db = readFileSync("node_modules/@ip-location-db/dbip-country-mmdb/dbip-country.mmdb");
    expect(isValidCountryDb(db)).toBe(true);
    expect(isValidCountryDb(Buffer.from("not a database"))).toBe(false);
  });
});
