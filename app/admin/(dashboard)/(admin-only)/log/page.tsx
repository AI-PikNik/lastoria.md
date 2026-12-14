import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/format";
import { AUDIT_SECTIONS, auditLink, chisinauDayStart, isAuditSection } from "@/lib/audit-labels";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Журнал действий" };

const PAGE_SIZE = 50;
const DAY = 24 * 60 * 60 * 1000;

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function AuditLogPage({ searchParams }: PageProps<"/admin/log">) {
  await requireModule("log");
  const tt = await getAdminT();
  const params = await searchParams;
  const section = isAuditSection(str(params.section)) ? str(params.section) : "";
  const userId = str(params.user);
  const q = str(params.q).slice(0, 100);
  const from = str(params.from);
  const to = str(params.to);
  const page = Math.max(1, Number.parseInt(str(params.page), 10) || 1);

  const fromDate = chisinauDayStart(from);
  const toDate = chisinauDayStart(to);
  const where: Prisma.AuditLogWhereInput = {
    ...(section ? { section } : {}),
    ...(userId ? { userId } : {}),
    ...(q ? { summary: { contains: q, mode: "insensitive" } } : {}),
    ...(fromDate || toDate
      ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lt: new Date(toDate.getTime() + DAY) } : {}) } }
      : {}),
  };

  const [rows, total, users] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(section || userId || q || from || to);

  const pageHref = (p: number) => {
    const sp = new URLSearchParams();
    if (section) sp.set("section", section);
    if (userId) sp.set("user", userId);
    if (q) sp.set("q", q);
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `/admin/log?${s}` : "/admin/log";
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Журнал действий")}</h1>
        <p className="text-sm text-muted-foreground">
          {tt("Кто и когда что менял в админке: заказы, товары и группы, склад, промо, доставка, тексты, настройки, сотрудники и входы. Записи хранятся 400 дней.")}
        </p>
      </div>

      <form method="get" action="/admin/log" className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-3 lg:grid-cols-6">
        <Input name="q" defaultValue={q} placeholder={tt("Поиск по описанию")} className="col-span-2" aria-label={tt("Поиск по описанию")} />
        <NativeSelect name="section" defaultValue={section} aria-label={tt("Раздел")}>
          <option value="">{tt("Все разделы")}</option>
          {Object.entries(AUDIT_SECTIONS).map(([key, label]) => (
            <option key={key} value={key}>
              {tt(label)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="user" defaultValue={userId} aria-label={tt("Сотрудник")}>
          <option value="">{tt("Все сотрудники")}</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
        <Input type="date" name="from" defaultValue={from} aria-label={tt("Дата с")} />
        <Input type="date" name="to" defaultValue={to} aria-label={tt("Дата по")} />
        <div className="col-span-2 flex gap-2 md:col-span-3 lg:col-span-6">
          <Button type="submit">{tt("Показать")}</Button>
          {filtered && (
            <Link href="/admin/log" className={buttonVariants({ variant: "outline" })}>
              {tt("Сбросить")}
            </Link>
          )}
          <span className="ml-auto self-center text-sm text-muted-foreground">{tt("Записей:")}{" "}{total}</span>
        </div>
      </form>

      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {rows.map((r) => {
          const href = auditLink(r.section, r.action, r.entityId);
          const label = isAuditSection(r.section) ? AUDIT_SECTIONS[r.section] : r.section;
          return (
            <li key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
              <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground sm:w-44 sm:flex-col sm:items-start sm:gap-0.5">
                <span className="tabular-nums">{formatDateTime(r.createdAt)}</span>
                <span className="font-medium text-foreground">{r.userName ?? tt("Система")}</span>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Badge variant={r.action === "delete" || r.action === "login_failed" ? "destructive" : "outline"}>{tt(label)}</Badge>
                <p className={cn("break-words text-sm", r.action === "login_failed" && "text-destructive")}>
                  {href ? (
                    <Link href={href} className="hover:text-primary hover:underline">
                      {r.summary}
                    </Link>
                  ) : (
                    r.summary
                  )}
                </p>
              </div>
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered ? tt("По этим условиям записей нет") : tt("Записей пока нет — они появятся после первых изменений в админке")}
          </li>
        )}
      </ul>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2" aria-label={tt("Страницы журнала")}>
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {tt("← Новее")}
            </Link>
          ) : null}
          <span className="text-sm text-muted-foreground">
            {tt("Стр.")}{" "}{page} {tt("из")}{" "}{pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {tt("Старее →")}
            </Link>
          ) : null}
        </nav>
      )}
    </div>
  );
}
