import "server-only";
import { prisma } from "@/lib/prisma";
import { adminName } from "@/lib/admin-data";
import type { Prisma } from "@/lib/generated/prisma/client";

/** Разделы журнала действий (подписи — в AUDIT_SECTIONS, lib/audit-labels.ts) */
export type AuditSection =
  | "orders"
  | "products"
  | "categories"
  | "promos"
  | "links"
  | "export"
  | "stock"
  | "delivery"
  | "content"
  | "settings"
  | "translations"
  | "users"
  | "customers"
  | "media"
  | "auth";

/** Хранить записи журнала не дольше этого срока */
const RETENTION_DAYS = 400;

/**
 * Записать действие сотрудника. Ошибка записи журнала не должна ломать само
 * действие — поэтому только пишем её в лог сервера.
 */
export async function audit(
  user: { id: string; name: string } | null,
  entry: {
    section: AuditSection;
    action: string;
    summary: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: user?.id ?? null,
        userName: user?.name ?? null,
        section: entry.section,
        action: entry.action,
        summary: entry.summary.slice(0, 1000),
        entityId: entry.entityId ?? null,
        details: (entry.details ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    // Изредка чистим старые записи, чтобы журнал не рос бесконечно
    if (Math.random() < 0.01) {
      await prisma.auditLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - RETENTION_DAYS * 86_400_000) } } });
    }
  } catch (error) {
    console.error("[audit] failed:", error);
  }
}

/** Названия объектов для описаний в журнале */
export const auditName = {
  async category(id: string) {
    const c = await prisma.category.findUnique({ where: { id }, include: { translations: true } });
    return c ? `«${adminName(c.translations, c.slug)}»` : "";
  },
  async product(id: string) {
    const p = await prisma.product.findUnique({ where: { id }, include: { translations: true } });
    return p ? `«${adminName(p.translations, p.slug)}»` : "";
  },
  async promo(id: string) {
    const p = await prisma.promo.findUnique({ where: { id }, select: { name: true } });
    return p ? `«${p.name}»` : "";
  },
  async stockItem(id: string) {
    const s = await prisma.stockItem.findUnique({ where: { id }, select: { name: true } });
    return s ? `«${s.name}»` : "";
  },
  async user(id: string) {
    const u = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true } });
    return u ? `${u.name} (${u.email})` : "";
  },
};

/** «Маргарита» из переводов формы (ru → ro → любой) */
export function nameFromTranslations(translations: Record<string, { name?: string }>, fallback = ""): string {
  const name = translations.ru?.name || translations.ro?.name || Object.values(translations).find((t) => t?.name)?.name || fallback;
  return name ? `«${name}»` : "";
}
