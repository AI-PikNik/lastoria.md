import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { Plus, QrCode, Unlink } from "lucide-react";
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
import { listLinkMisses } from "@/lib/link-misses";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Ссылки и QR" };

export default async function AdminLinksPage() {
  await requireModule("links");
  const tt = await getAdminT();
  const links = await prisma.promoLink.findMany({
    orderBy: { createdAt: "desc" },
    include: { promo: { select: { name: true, code: true } } },
  });
  const [periods, visitStats, misses] = await Promise.all([
    linkPeriodClicks(links.map((l) => l.id)),
    prisma.promoLinkVisit.groupBy({ by: ["linkId", "status"], _count: { _all: true } }),
    listLinkMisses(30),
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
                      <PromoLinkToggle id={link.id} isActive={link.isActive} clicks={link.clicks} />
                      <CopyLinkButton url={url} label={tt("Ссылка")} />
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/links/${link.id}`}>
                          <QrCode className="size-4" /> {tt("QR и статистика")}
                        </Link>
                      </Button>
                      <DeleteButton
                        action={deletePromoLink.bind(null, link.id)}
                        confirmText={
                          link.clicks > 0
                            ? tt(
                                "Удалить ссылку «{0}»? По ней уже {1} переходов — QR-код напечатан или ссылка опубликована. После удаления все они будут вести на главную страницу без акции, а статистика ссылки удалится. Если ссылка больше не нужна, лучше выключите её переключателем: статистика сохранится, и её можно будет включить снова.",
                                { 0: link.name, 1: link.clicks }
                              )
                            : tt("Удалить ссылку «{0}»? Напечатанные QR-коды с ней будут вести на главную страницу.", { 0: link.name })
                        }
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

      <section className="rounded-xl border border-border bg-card" aria-labelledby="misses-title">
        <div className="border-b border-border px-4 py-3">
          <h2 id="misses-title" className="flex items-center gap-2 font-semibold">
            <Unlink className="size-4" aria-hidden /> {tt("Переходы по удалённым и выключенным ссылкам")}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {tt("За 30 дней. Такие посетители попадают на главную страницу без акции. Если здесь есть переходы — где-то остались напечатанные QR-коды или реклама со старым адресом: создайте ссылку с этим адресом заново или включите выключенную.")}
          </p>
        </div>
        {misses.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">{tt("Таких переходов нет — все QR-коды и ссылки ведут куда нужно.")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tt("Адрес")}</TableHead>
                <TableHead>{tt("Что со ссылкой")}</TableHead>
                <TableHead className="text-right">{tt("Переходы")}</TableHead>
                <TableHead className="text-right">{tt("Последний")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {misses.map((m) => (
                <TableRow key={m.slug}>
                  <TableCell className="break-all font-mono text-sm">/go/{m.slug}</TableCell>
                  <TableCell className="text-sm">
                    {m.linkActive && m.linkId ? (
                      <Link href={`/admin/links/${m.linkId}`} className="text-success hover:underline">
                        {tt("Сейчас адрес снова работает")}
                      </Link>
                    ) : m.linkId ? (
                      <Link href={`/admin/links/${m.linkId}`} className="text-primary hover:underline">
                        {tt("Выключена — открыть и включить")}
                      </Link>
                    ) : m.history?.kind === "renamed" ? (
                      tt("Адрес изменён {0} на /go/{1}", { 0: formatDate(m.history.at), 1: m.history.to ?? "" })
                    ) : m.history?.kind === "deleted" ? (
                      tt("Удалена {0}", { 0: formatDate(m.history.at) })
                    ) : (
                      tt("Такой ссылки не было — опечатка или чужой адрес")
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    <b>{m.hits}</b>
                    <div className="text-xs text-muted-foreground">{tt("дней с переходами: {0}", { 0: m.days })}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">{formatDateTime(m.lastAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
