import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { defaultOrderHours, orderingStatus, parseOrderHours, type OrderHours } from "@/lib/order-hours";
import { nextOrderStatus } from "@/lib/constants";
import { promoRunning, promoTermChanges, type PromoTerms } from "@/lib/promo-changes";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

/** 2026-12-14 — понедельник; Кишинёв зимой UTC+2 */
const at = (local: string) => new Date(`${local}:00+02:00`);

function hours(patch: Partial<OrderHours> = {}): OrderHours {
  return { ...defaultOrderHours(), enabled: true, ...patch };
}

describe("часы приёма заказов на сайте", () => {
  it("выключено — заказы принимаются всегда", () => {
    expect(orderingStatus(defaultOrderHours(), at("2026-12-14T03:00")).open).toBe(true);
  });

  it("внутри и вне окна, с ближайшим открытием", () => {
    const h = hours();
    expect(orderingStatus(h, at("2026-12-14T12:00"))).toEqual({ open: true, until: "22:00" });
    expect(orderingStatus(h, at("2026-12-14T08:30"))).toEqual({ open: false, next: { inDays: 0, day: "mon", time: "10:00" } });
    expect(orderingStatus(h, at("2026-12-14T23:10"))).toEqual({ open: false, next: { inDays: 1, day: "tue", time: "10:00" } });
  });

  it("выходные дни и закрытие за N минут", () => {
    const h = hours({ cutoffMinutes: 30 });
    h.days.tue.closed = true;
    expect(orderingStatus(h, at("2026-12-14T21:45")).open).toBe(false);
    expect(orderingStatus(h, at("2026-12-14T21:45")).next).toEqual({ inDays: 2, day: "wed", time: "10:00" });
  });

  it("окно через полночь: с 18:00 до 02:00", () => {
    const h = hours();
    h.days.mon = { closed: false, open: "18:00", close: "02:00" };
    h.days.tue = { closed: true, open: "10:00", close: "22:00" };
    expect(orderingStatus(h, at("2026-12-14T23:30")).open).toBe(true);
    expect(orderingStatus(h, at("2026-12-15T01:30"))).toEqual({ open: true, until: "02:00" });
    expect(orderingStatus(h, at("2026-12-15T02:30")).open).toBe(false);
  });

  it("мусор из базы не ломает расписание", () => {
    const h = parseOrderHours({ enabled: true, cutoffMinutes: 9999, days: { mon: { open: "25:00", close: "x", closed: "yes" } } });
    expect(h.cutoffMinutes).toBe(180);
    expect(h.days.mon).toEqual({ closed: false, open: "10:00", close: "22:00" });
    expect(parseOrderHours(null).enabled).toBe(false);
  });

  it("сервер отклоняет заказ с сайта вне часов, админка — нет", () => {
    expect(readFileSync("lib/actions/checkout.ts", "utf8")).toMatch(/if \(!orderingStatus\(parseOrderHours\(hoursRow\?\.orderHours\)\)\.open\) return \{ ok: false, error: "validation\.closed" \}/);
    expect(readFileSync("lib/actions/staff-orders.ts", "utf8")).not.toContain("orderingStatus");
    for (const loc of ["ru", "ro", "en", "it"]) {
      const m = JSON.parse(readFileSync(`messages/${loc}.json`, "utf8"));
      expect(m.validation.closed, loc).toBeTruthy();
      expect(Object.keys(m.ordering).sort(), loc).toEqual(["closedHint", "closedTitle", "reopenDay", "reopenToday", "reopenTomorrow"]);
    }
    // Плашка — клиентский компонент: словарь должен уходить в браузер
    expect(readFileSync("app/[locale]/layout.tsx", "utf8")).toMatch(/CLIENT_NAMESPACES = \[[^\]]*"ordering"/);
  });
});

describe("статусы заказа", () => {
  it("«В пути» — только у доставки", () => {
    expect(nextOrderStatus("READY_FOR_PICKUP", "DELIVERY")).toBe("OUT_FOR_DELIVERY");
    expect(nextOrderStatus("READY_FOR_PICKUP", "PICKUP")).toBe("COMPLETED");
    expect(nextOrderStatus("PREPARING", "PICKUP")).toBe("READY_FOR_PICKUP");
    expect(readFileSync("lib/actions/orders.ts", "utf8")).toContain("nextOrderStatus(order.status, order.fulfillment)");
  });
});

describe("подтверждение изменений действующей акции", () => {
  const base: PromoTerms = {
    code: "INSTA20",
    type: "PERCENT",
    value: 20,
    scope: "PRODUCT",
    targetIds: ["a", "b"],
    bundleQty: null,
    minOrderAmount: null,
    startsAt: "2026-12-01T08:00:12.345Z",
    endsAt: "2026-12-31T21:59:00.000Z",
    isActive: true,
    maxUses: 100,
    onePerPhone: true,
    linkOnly: false,
    channel: "SITE",
  };

  it("без изменений — без вопроса (регистр кода, порядок товаров, секунды не в счёт)", () => {
    expect(promoTermChanges(base, { ...base, code: " insta20 ", targetIds: ["b", "a"], startsAt: "2026-12-01T08:00:00.000Z" })).toEqual([]);
  });

  it("видно, что именно меняется", () => {
    expect(promoTermChanges(base, { ...base, value: 15, maxUses: null, isActive: false })).toEqual(["value", "isActive", "maxUses"]);
  });

  it("действует ли акция сейчас", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    expect(promoRunning(base, now)).toBe(true);
    expect(promoRunning({ ...base, isActive: false }, now)).toBe(false);
    expect(promoRunning({ ...base, startsAt: "2026-12-20T00:00:00Z" }, now)).toBe(false);
  });
});

describe("иконки сайта", () => {
  it("favicon.ico собирается из PNG 16, 32, 48", async () => {
    const { buildIco } = await import("@/lib/favicon");
    const png = (n: number) => Buffer.from(`png-${n}`);
    const ico = buildIco([16, 32, 48].map((size) => ({ size, data: png(size) })));
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    expect([ico[6], ico[22], ico[38]]).toEqual([16, 32, 48]);
    const offset = ico.readUInt32LE(6 + 12);
    expect(ico.subarray(offset, offset + 6).toString()).toBe("png-16");
  });

  it("нарезка реальной картинки sharp: размеры и iPhone без прозрачности", async () => {
    const sharp = (await import("sharp")).default;
    const src = await sharp({ create: { width: 600, height: 300, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer();
    const out = await sharp(src).resize(180, 180, { fit: "contain", background: "#f6ebd8" }).flatten({ background: "#f6ebd8" }).png().toBuffer();
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([180, 180, false]);
    expect(inflateSync).toBeTypeOf("function");
  });

  it("в <head> и манифесте — набор размеров, а не один файл", () => {
    const fav = readFileSync("lib/favicon.ts", "utf8");
    expect(fav).toContain('{ url: "/favicon.ico", sizes: "48x48" }');
    expect(fav).toContain('sizes: "512x512"');
    expect(readFileSync("app/manifest.ts", "utf8")).toContain("manifestIcons(");
    expect(readFileSync("app/[locale]/layout.tsx", "utf8")).toContain("iconMetadata(await getIconSources())");
  });
});

describe("сайт", () => {
  it("«Алкоголь 18+» в подвале и карте сайта — только при товарах 18+; «Акции» в подвале", () => {
    const footer = readFileSync("components/public/footer.tsx", "utf8");
    expect(footer).toContain("hasVisibleAgeRestricted()");
    expect(readFileSync("lib/footer-layout.ts", "utf8")).toContain('l.key !== "agePolicy" || options.showAgePolicy');
    expect(readFileSync("lib/footer-layout.ts", "utf8")).toContain('promotions: "/promotions"');
    const sitemap = readFileSync("app/sitemap.ts", "utf8");
    expect(sitemap).not.toMatch(/path: "\/age-policy"/);
    expect(sitemap).toContain('...(agePolicy ? entry("/age-policy"');
  });

  it("хлебные крошки — компактные кнопки 28 px с зоной нажатия 44 px", () => {
    const code = readFileSync("components/public/breadcrumbs.tsx", "utf8");
    expect(code).toContain("h-7");
    expect(code).toContain("after:-inset-y-2");
  });

  it("номер заказа с пробелом после №", () => {
    expect(readFileSync("lib/receipt-html.ts", "utf8")).toContain("№ ${e(data.number)}");
    expect(JSON.parse(readFileSync("messages/ru.json", "utf8")).order.title).toBe("Заказ № {number}");
  });
});

describe("подвал сайта: колонки из настроек", async () => {
  const { defaultFooterLayout, footerColumnsFor, parseFooterLayout, FOOTER_PAGE_KEYS } = await import("@/lib/footer-layout");

  it("по умолчанию — «Информация» и «Документы», заголовки стандартные", () => {
    const cols = footerColumnsFor(defaultFooterLayout(), "ru", { showAgePolicy: true });
    expect(cols.map((c) => c.title)).toEqual([null, null]);
    expect(cols[0].links.map((l) => l.key)).toEqual(["promotions", "about", "delivery", "contacts"]);
    expect(cols[1].links.map((l) => l.href)).toEqual(["/age-policy", "/privacy", "/terms", "/cookies"]);
  });

  it("порядок, перенос, скрытие и свои заголовки; «Алкоголь 18+» — только при товарах 18+", () => {
    const layout = parseFooterLayout({
      columns: [
        { title: { ru: "Гостям", ro: "Oaspeți" }, links: [{ key: "contacts" }, { key: "about", visible: false }, { key: "terms" }] },
        { title: {}, links: [{ key: "agePolicy" }, { key: "hack" }, { key: "contacts" }] },
      ],
    });
    // Каждая страница ровно один раз; недостающие — в свою стандартную колонку в конец
    const all = layout.columns.flatMap((c) => c.links.map((l) => l.key)).sort();
    expect(all).toEqual([...FOOTER_PAGE_KEYS].sort());
    const ru = footerColumnsFor(layout, "ru", { showAgePolicy: false });
    expect(ru[0].title).toBe("Гостям");
    expect(ru[0].links.map((l) => l.key)).toEqual(["contacts", "terms", "promotions", "delivery"]);
    expect(ru[1].links.map((l) => l.key)).not.toContain("agePolicy");
    // Нет перевода заголовка — румынский
    expect(footerColumnsFor(layout, "en", { showAgePolicy: true })[0].title).toBe("Oaspeți");
  });

  it("мусор в базе — стандартный подвал", () => {
    expect(parseFooterLayout("x")).toEqual(defaultFooterLayout());
    expect(parseFooterLayout(null)).toEqual(defaultFooterLayout());
  });

  it("подвал сайта берёт колонки из настроек, заголовки на 4 языках", () => {
    expect(readFileSync("components/public/footer.tsx", "utf8")).toContain("footerColumnsFor(settings.footerLayout, locale, { showAgePolicy })");
    for (const loc of ["ru", "ro", "en", "it"]) {
      const f = JSON.parse(readFileSync(`messages/${loc}.json`, "utf8")).footer;
      expect([f.columnInfo, f.columnDocs, f.contactsTitle].every(Boolean), loc).toBe(true);
    }
  });
});

describe("порядок акций на странице «Акции»", async () => {
  const { compareShowcase } = await import("@/lib/promo-showcase-calc");
  const p = (id: string, pinned: boolean, order: number, ends: string) => ({
    id,
    showcasePinned: pinned,
    showcaseOrder: order,
    endsAt: new Date(ends),
    createdAt: new Date("2026-12-01"),
  });

  it("закреплённые выше, дальше порядок из админки, при равенстве — кто раньше заканчивается", () => {
    const list = [p("a", false, 2, "2026-12-30"), p("b", true, 5, "2027-01-30"), p("c", false, 1, "2027-02-01"), p("d", false, 1, "2026-12-25"), p("e", true, 0, "2027-03-01")];
    expect(list.sort(compareShowcase).map((x) => x.id)).toEqual(["e", "b", "d", "c", "a"]);
  });

  it("сайт сортирует только действующие, завершённые — отдельно", () => {
    const code = readFileSync("lib/promo-showcase.ts", "utf8");
    expect(code).toContain(".filter((c) => c.reason === null).sort((a, b) => compareShowcase(a.p, b.p))");
    expect(readFileSync("lib/actions/promos.ts", "utf8")).toMatch(/export async function reorderShowcase[\s\S]*requireModule\("promos", "EDIT"\)/);
  });
});
