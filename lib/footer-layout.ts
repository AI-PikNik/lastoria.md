/**
 * Подвал сайта: две колонки ссылок под контактами. Порядок, колонка и
 * видимость каждой страницы, заголовки колонок на 4 языках — Настройки →
 * «Подвал сайта» (поле settings.footerLayout). Пустой заголовок — стандартный
 * («Информация» / «Документы» из переводов сайта).
 */
import { LOCALES, type AppLocale } from "@/lib/i18n/locales";

export const FOOTER_PAGES = {
  promotions: "/promotions",
  about: "/about",
  delivery: "/delivery",
  contacts: "/contacts",
  agePolicy: "/age-policy",
  privacy: "/privacy",
  terms: "/terms",
  cookies: "/cookies",
} as const;
export type FooterPageKey = keyof typeof FOOTER_PAGES;
export const FOOTER_PAGE_KEYS = Object.keys(FOOTER_PAGES) as FooterPageKey[];

/** Подписи страниц для админки */
export const FOOTER_PAGE_LABELS: Record<FooterPageKey, string> = {
  promotions: "Акции",
  about: "О нас",
  delivery: "Доставка и оплата",
  contacts: "Контакты",
  agePolicy: "Алкоголь 18+",
  privacy: "Политика конфиденциальности",
  terms: "Публичная оферта",
  cookies: "Политика cookies",
};

export interface FooterLink {
  key: FooterPageKey;
  visible: boolean;
}

export interface FooterColumn {
  /** Заголовок на 4 языках; пустой — стандартный */
  title: Partial<Record<AppLocale, string>>;
  links: FooterLink[];
}

export interface FooterLayout {
  columns: [FooterColumn, FooterColumn];
}

export function defaultFooterLayout(): FooterLayout {
  const link = (key: FooterPageKey): FooterLink => ({ key, visible: true });
  return {
    columns: [
      { title: {}, links: (["promotions", "about", "delivery", "contacts"] as const).map(link) },
      { title: {}, links: (["agePolicy", "privacy", "terms", "cookies"] as const).map(link) },
    ],
  };
}

function isPageKey(value: unknown): value is FooterPageKey {
  return typeof value === "string" && (FOOTER_PAGE_KEYS as string[]).includes(value);
}

/**
 * Из JSON в базе: каждая страница ровно один раз. Неизвестное отбрасывается,
 * страницы, которых нет в сохранённой настройке (новые в будущих версиях), —
 * в стандартную колонку в конец.
 */
export function parseFooterLayout(raw: unknown): FooterLayout {
  const def = defaultFooterLayout();
  const cols = raw && typeof raw === "object" && Array.isArray((raw as { columns?: unknown }).columns) ? ((raw as { columns: unknown[] }).columns) : null;
  if (!cols) return def;
  const seen = new Set<FooterPageKey>();
  const out = [0, 1].map((i) => {
    const c = (cols[i] && typeof cols[i] === "object" ? cols[i] : {}) as { title?: unknown; links?: unknown };
    const title: Partial<Record<AppLocale, string>> = {};
    if (c.title && typeof c.title === "object") {
      for (const loc of LOCALES) {
        const v = (c.title as Record<string, unknown>)[loc];
        if (typeof v === "string" && v.trim()) title[loc] = v.trim().slice(0, 40);
      }
    }
    const links: FooterLink[] = [];
    for (const l of Array.isArray(c.links) ? c.links : []) {
      const key = (l as { key?: unknown })?.key;
      if (!isPageKey(key) || seen.has(key)) continue;
      seen.add(key);
      links.push({ key, visible: (l as { visible?: unknown }).visible !== false });
    }
    return { title, links };
  }) as [FooterColumn, FooterColumn];
  def.columns.forEach((col, i) => {
    for (const l of col.links) if (!seen.has(l.key)) out[i].links.push({ ...l });
  });
  return { columns: out };
}

/** Колонки для сайта: заголовок на языке страницы (или null — стандартный) и видимые ссылки */
export function footerColumnsFor(
  layout: FooterLayout,
  locale: AppLocale,
  options: { showAgePolicy: boolean }
): { title: string | null; links: { key: FooterPageKey; href: string }[] }[] {
  return layout.columns.map((col) => ({
    title: col.title[locale] || col.title.ro || null,
    links: col.links
      .filter((l) => l.visible && (l.key !== "agePolicy" || options.showAgePolicy))
      .map((l) => ({ key: l.key, href: FOOTER_PAGES[l.key] })),
  }));
}
