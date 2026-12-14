import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));

const store = new Map<string, { hits: number; reason: string }>();
const formerSlugs = new Set<string>();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: {
      findFirst: vi.fn(async ({ where }) => {
        const texts: string[] = where.OR.map((o: { summary: { contains: string } }) => o.summary.contains);
        return [...formerSlugs].some((slug) => texts.some((t) => t.includes(`/go/${slug}`))) ? { id: "a" } : null;
      }),
    },
    promoLinkMiss: {
      findUnique: vi.fn(async ({ where }) => (store.has(where.slug_day.slug) ? { slug: where.slug_day.slug } : null)),
      count: vi.fn(async () => store.size),
      upsert: vi.fn(async ({ where, create, update }) => {
        const key = where.slug_day.slug;
        const row = store.get(key);
        if (row) store.set(key, { hits: row.hits + update.hits.increment, reason: update.reason });
        else store.set(key, { hits: create.hits, reason: create.reason });
      }),
    },
  },
}));

const { missHistory, recordLinkMiss, MISS_DAILY_SLUG_CAP } = await import("@/lib/link-misses");

describe("переходы по удалённым и выключенным ссылкам", () => {
  beforeEach(() => {
    store.clear();
    formerSlugs.clear();
  });

  it("считает переходы по адресу и запоминает причину", async () => {
    await recordLinkMiss("flyer", "UNKNOWN");
    await recordLinkMiss("flyer", "UNKNOWN");
    await recordLinkMiss("menu", "DISABLED");
    expect(store.get("flyer")).toEqual({ hits: 2, reason: "UNKNOWN" });
    expect(store.get("menu")).toEqual({ hits: 1, reason: "DISABLED" });
  });

  it("не пишет мусорные адреса и не растёт сверх предела в день", async () => {
    await recordLinkMiss("../etc/passwd", "UNKNOWN");
    await recordLinkMiss("wp-admin.php", "UNKNOWN");
    expect(store.size).toBe(0);
    for (let i = 0; i < MISS_DAILY_SLUG_CAP + 5; i++) await recordLinkMiss(`scan-${i}`, "UNKNOWN");
    expect(store.size).toBe(MISS_DAILY_SLUG_CAP);
    // Уже записанный адрес считается и после предела
    await recordLinkMiss("scan-0", "UNKNOWN");
    expect(store.get("scan-0")?.hits).toBe(2);
    // Свои бывшие ссылки (удалённые, переименованные, выключенные) — без предела
    formerSlugs.add("flyer-winter");
    await recordLinkMiss("flyer-winter", "UNKNOWN");
    await recordLinkMiss("menu", "DISABLED");
    await recordLinkMiss("random-xyz", "UNKNOWN");
    expect(store.get("flyer-winter")?.hits).toBe(1);
    expect(store.get("menu")?.hits).toBe(1);
    expect(store.has("random-xyz")).toBe(false);
  });

  it("по журналу действий видно, что ссылку удалили или переименовали", () => {
    const at = new Date("2026-12-10T10:00:00Z");
    expect(missHistory("flyer", [{ action: "delete", summary: "Удалена ссылка «Флаер» (/go/flyer, переходов: 12)", createdAt: at }])).toEqual({ kind: "deleted", at });
    expect(
      missHistory("flyer", [{ action: "update", summary: "Изменена ссылка «Флаер» (адрес изменён: /go/flyer → /go/flyer-2027)", createdAt: at }])
    ).toEqual({ kind: "renamed", to: "flyer-2027", at });
    // Чужой адрес с тем же началом не путаем
    expect(missHistory("fly", [{ action: "delete", summary: "Удалена ссылка «Флаер» (/go/flyer, переходов: 12)", createdAt: at }])).toBeNull();
  });

  it("/go пишет промах, адрес использованной ссылки меняется только с подтверждением", () => {
    const route = readFileSync("app/go/[slug]/route.ts", "utf8");
    expect(route).toMatch(/recordLinkMiss\(slug, link \? "DISABLED" : "UNKNOWN"\)/);
    const action = readFileSync("lib/actions/promo-links.ts", "utf8");
    expect(action).toMatch(/current\.clicks > 0 && formData\.get\("confirmSlugChange"\) !== "1"/);
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    expect(schema).toMatch(/model PromoLinkMiss \{/);
  });

  it("флаги стран — рисунком SVG, а не эмодзи (Windows их не показывает)", () => {
    const view = readFileSync("components/admin/link-analytics.tsx", "utf8");
    expect(view).toContain("<CountryFlag");
    expect(view).not.toMatch(/countryFlag\(/);
    expect(readFileSync("components/admin/link-analytics.tsx", "utf8")).toMatch(/\["1", "Сегодня"\]/);
  });
});
