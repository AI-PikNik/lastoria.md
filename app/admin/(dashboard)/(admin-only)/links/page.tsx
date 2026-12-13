import Link from "next/link";
import { Plus, QrCode } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/format";
import { getSiteUrl } from "@/lib/site-url";
import { LINK_TARGET_LABELS } from "@/lib/promo-link";
import { linkPeriodClicks } from "@/lib/promo-links-data";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteButton } from "@/components/admin/delete-button";
import { CopyLinkButton } from "@/components/admin/link-qr";
import { PromoLinkToggle } from "@/components/admin/promo-link-toggle";
import { deletePromoLink } from "@/lib/actions/promo-links";
import { getAdminT } from "@/lib/admin-i18n/server";

export const metadata = { title: "Ссылки и QR" };

export default async function AdminLinksPage() {
  const tt = await getAdminT();
  const links = await prisma.promoLink.findMany({
    orderBy: { createdAt: "desc" },
    include: { promo: { select: { name: true, code: true } } },
  });
  const [periods, visitStats] = await Promise.all([
    linkPeriodClicks(links.map((l) => l.id)),
    prisma.promoLinkVisit.groupBy({ by: ["linkId", "status"], _count: { _all: true } }),
  ]);
  const visitsOf = (id: string, status?: "CONVERTED") =>
    visitStats.filter((r) => r.linkId === id && (!status || r.status === status)).reduce((s, r) => s + r._count._all, 0);
  const site = getSiteUrl();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{tt("Ссылки и QR-коды")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {tt("Своя «динамическая» ссылка без платных сервисов: QR-код ведёт на")}{" "}{site}{tt("/go/…, а сайт сам выбирает язык посетителя, считает переходы и подставляет промокод акции. Куда ведёт ссылка, можно менять, не перепечатывая код.")}
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/links/new">
            <Plus className="size-4" /> {tt("Новая ссылка")}
          </Link>
        </Button>
      </div>

      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tt("Название")}</TableHead>
              <TableHead>{tt("Куда / акция")}</TableHead>
              <TableHead className="text-right">{tt("Переходы")}</TableHead>
              <TableHead className="text-right">{tt("Заказы")}</TableHead>
              <TableHead>{tt("Статус")}</TableHead>
              <TableHead className="text-right">{tt("Действия")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.map((link) => {
              const url = `${site}/go/${link.slug}`;
              const period = periods.get(link.id) ?? { d7: 0, d30: 0 };
              return (
                <TableRow key={link.id}>
                  <TableCell>
                    <Link href={`/admin/links/${link.id}`} className="font-medium hover:underline">
                      {link.name}
                    </Link>
                    <div className="break-all text-xs text-muted-foreground">/go/{link.slug}</div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {tt(LINK_TARGET_LABELS[link.target])}
                    {link.locale && <span className="text-muted-foreground"> · {link.locale.toUpperCase()}</span>}
                    {link.promo ? (
                      <div className="text-xs text-success">
                        {link.promo.name} · {link.promo.code}
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">{tt("без акции")}</div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    <b>{visitsOf(link.id)}</b> <span className="text-xs text-muted-foreground">{tt("уник.")}</span>
                    <div className="text-xs text-muted-foreground">
                      {tt("открытий:")}{" "}{link.clicks} {tt("· 7 дн:")}{" "}{period.d7} {tt("· 30 дн:")}{" "}{period.d30}
                    </div>
                    {link.lastClickAt && (
                      <div className="text-xs text-muted-foreground">{tt("посл.:")}{" "}{formatDateTime(link.lastClickAt)}</div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    <b>{visitsOf(link.id, "CONVERTED")}</b>
                    {visitsOf(link.id) > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {Math.round((visitsOf(link.id, "CONVERTED") / visitsOf(link.id)) * 1000) / 10} %
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={link.isActive ? "success" : "outline"}>{link.isActive ? tt("Работает") : tt("Выключена")}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <PromoLinkToggle id={link.id} isActive={link.isActive} />
                      <CopyLinkButton url={url} label={tt("Ссылка")} />
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/links/${link.id}`}>
                          <QrCode className="size-4" /> {tt("QR и статистика")}
                        </Link>
                      </Button>
                      <DeleteButton
                        action={deletePromoLink.bind(null, link.id)}
                        confirmText={tt("Удалить ссылку «{0}»? Напечатанные QR-коды с ней будут вести на главную страницу.", { 0: link.name })}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {links.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {tt("Ссылок ещё нет. Создайте первую — например, для наклейки на столе.")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
