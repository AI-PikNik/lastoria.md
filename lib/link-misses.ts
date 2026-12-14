import { prisma } from "@/lib/prisma";
import { chisinauToday, LINK_SLUG_RE } from "@/lib/promo-link";
import { daysAgo } from "@/lib/promo-links-data";

/** UNKNOWN — ссылки с таким адресом нет (удалена, переименована, опечатка); DISABLED — выключена */
export type LinkMissReason = "UNKNOWN" | "DISABLED";

/**
 * Сколько разных адресов в день записываем. Сканеры перебирают случайные
 * /go/<что-угодно> — без предела таблица росла бы без пользы.
 */
export const MISS_DAILY_SLUG_CAP = 200;

/**
 * Переход по адресу /go/<slug>, который никуда не ведёт: ссылку удалили,
 * переименовали, выключили или в адресе опечатка. Посетитель всё равно уходит
 * на главную, а здесь видно, что где-то остались «потерянные» QR-коды.
 */
export async function recordLinkMiss(slug: string, reason: LinkMissReason, now: Date = new Date()): Promise<void> {
  if (!LINK_SLUG_RE.test(slug)) return;
  const day = new Date(`${chisinauToday(now)}T00:00:00Z`);
  const where = { slug_day: { slug, day } };
  const existing = await prisma.promoLinkMiss.findUnique({ where, select: { slug: true } });
  if (
    !existing &&
    (await prisma.promoLinkMiss.count({ where: { day } })) >= MISS_DAILY_SLUG_CAP &&
    // Предел — только для чужих адресов: свои бывшие ссылки записываем всегда
    !(reason === "DISABLED" || (await isFormerSlug(slug)))
  ) {
    return;
  }
  await prisma.promoLinkMiss.upsert({
    where,
    create: { slug, day, reason, hits: 1, lastAt: now },
    update: { reason, hits: { increment: 1 }, lastAt: now },
  });
}

/** Условия поиска в журнале действий: ссылку с этим адресом удаляли или переименовывали */
export function formerSlugAuditWhere(slug: string) {
  return {
    section: "links",
    OR: [
      { action: "delete", summary: { contains: `(/go/${slug},` } },
      { action: "update", summary: { contains: `адрес изменён: /go/${slug} →` } },
    ],
  };
}

/** Адрес когда-то был нашей ссылкой (по журналу действий) */
export async function isFormerSlug(slug: string): Promise<boolean> {
  return !!(await prisma.auditLog.findFirst({ where: formerSlugAuditWhere(slug), select: { id: true } }));
}

export interface LinkMissRow {
  slug: string;
  reason: LinkMissReason;
  hits: number;
  days: number;
  lastAt: Date;
  /** Что известно из журнала действий: удалена / переименована (новый адрес) */
  history: { kind: "deleted" | "renamed"; to?: string; at: Date } | null;
  /** Ссылка с этим адресом сейчас есть (её создали заново или оставили выключенной) */
  linkId: string | null;
  /** Ссылка с этим адресом сейчас есть и включена — адрес снова работает */
  linkActive: boolean;
}

/** Переходы по удалённым, выключенным и неизвестным адресам за последние days дней */
export async function listLinkMisses(days = 30, limit = 50): Promise<LinkMissRow[]> {
  const groups = await prisma.promoLinkMiss.groupBy({
    by: ["slug"],
    where: { day: { gte: daysAgo(days) } },
    _sum: { hits: true },
    _count: { _all: true },
    _max: { lastAt: true },
    orderBy: { _sum: { hits: "desc" } },
    take: limit,
  });
  if (groups.length === 0) return [];
  const slugs = groups.map((g) => g.slug);
  const [latest, links, audits] = await Promise.all([
    prisma.promoLinkMiss.findMany({ where: { slug: { in: slugs } }, orderBy: { lastAt: "desc" }, distinct: ["slug"], select: { slug: true, reason: true } }),
    prisma.promoLink.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, isActive: true } }),
    prisma.auditLog.findMany({
      where: { section: "links", action: { in: ["delete", "update"] }, OR: slugs.map((slug) => ({ summary: { contains: `/go/${slug}` } })) },
      orderBy: { createdAt: "desc" },
      select: { action: true, summary: true, createdAt: true },
      take: 500,
    }),
  ]);
  return groups.map((g) => ({
    slug: g.slug,
    reason: (latest.find((l) => l.slug === g.slug)?.reason ?? "UNKNOWN") as LinkMissReason,
    hits: g._sum.hits ?? 0,
    days: g._count._all,
    lastAt: g._max.lastAt ?? new Date(0),
    history: missHistory(g.slug, audits),
    linkId: links.find((l) => l.slug === g.slug)?.id ?? null,
    linkActive: links.find((l) => l.slug === g.slug)?.isActive ?? false,
  }));
}

/** По записям журнала: ссылку с этим адресом удалили или переименовали (последнее событие) */
export function missHistory(
  slug: string,
  audits: { action: string; summary: string; createdAt: Date }[]
): LinkMissRow["history"] {
  for (const a of audits) {
    if (a.action === "delete" && a.summary.includes(`(/go/${slug},`)) return { kind: "deleted", at: a.createdAt };
    const renamed = a.summary.match(/адрес изменён: \/go\/([a-z0-9-]+) → \/go\/([a-z0-9-]+)\)/);
    if (a.action === "update" && renamed && renamed[1] === slug) return { kind: "renamed", to: renamed[2], at: a.createdAt };
  }
  return null;
}
