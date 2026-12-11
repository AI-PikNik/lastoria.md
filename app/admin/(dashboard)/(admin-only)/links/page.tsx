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

export const metadata = { title: "Ссылки и QR" };

export default async function AdminLinksPage() {
  const links = await prisma.promoLink.findMany({
    orderBy: { createdAt: "desc" },
    include: { promo: { select: { name: true, code: true } } },
  });
  const periods = await linkPeriodClicks(links.map((l) => l.id));
  const site = getSiteUrl();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Ссылки и QR-коды</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Своя «динамическая» ссылка без платных сервисов: QR-код ведёт на {site}/go/…, а сайт сам выбирает язык
            посетителя, считает переходы и подставляет промокод акции. Куда ведёт ссылка, можно менять, не
            перепечатывая код.
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/links/new">
            <Plus className="size-4" /> Новая ссылка
          </Link>
        </Button>
      </div>

      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Название</TableHead>
              <TableHead>Куда / акция</TableHead>
              <TableHead className="text-right">Переходы</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead className="text-right">Действия</TableHead>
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
                    {LINK_TARGET_LABELS[link.target]}
                    {link.locale && <span className="text-muted-foreground"> · {link.locale.toUpperCase()}</span>}
                    {link.promo ? (
                      <div className="text-xs text-success">
                        {link.promo.name} · {link.promo.code}
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">без акции</div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    <b>{link.clicks}</b>
                    <div className="text-xs text-muted-foreground">
                      7 дн: {period.d7} · 30 дн: {period.d30}
                    </div>
                    {link.lastClickAt && (
                      <div className="text-xs text-muted-foreground">посл.: {formatDateTime(link.lastClickAt)}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={link.isActive ? "success" : "outline"}>{link.isActive ? "Работает" : "Выключена"}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <PromoLinkToggle id={link.id} isActive={link.isActive} />
                      <CopyLinkButton url={url} label="Ссылка" />
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/links/${link.id}`}>
                          <QrCode className="size-4" /> QR и статистика
                        </Link>
                      </Button>
                      <DeleteButton
                        action={deletePromoLink.bind(null, link.id)}
                        confirmText={`Удалить ссылку «${link.name}»? Напечатанные QR-коды с ней будут вести на главную страницу.`}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {links.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  Ссылок ещё нет. Создайте первую — например, для наклейки на столе.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
