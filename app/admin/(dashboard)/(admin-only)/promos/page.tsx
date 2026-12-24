import { requireModule } from "@/lib/auth-guard";
import { ShowcaseOrder } from "@/components/admin/showcase-order";
import Link from "next/link";
import { ExternalLink, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PromoToggle } from "@/components/admin/promo-toggle";
import { DeleteButton } from "@/components/admin/delete-button";
import { deletePromo } from "@/lib/actions/promos";
import { countPromoUses } from "@/lib/promo-limits";
import { PromoShowcaseToggle } from "@/components/admin/promo-showcase-toggle";
import { compareShowcase, showcaseBlockReason } from "@/lib/promo-showcase-calc";
import { cn } from "@/lib/utils";
import { getAdminT } from "@/lib/admin-i18n/server";

const TYPE_LABELS: Record<string, string> = {
  PERCENT: "Процент",
  FIXED: "Фикс. сумма",
  PRODUCT_OVERRIDE: "Спец. цена",
  BUNDLE: "Комплект",
};

const SCOPE_LABELS: Record<string, string> = {
  PRODUCT: "Товар",
  CATEGORY: "Категория",
  PRODUCT_TYPE: "Тип товара",
  CART: "Корзина",
};

export default async function AdminPromosPage({ searchParams }: PageProps<"/admin/promos">) {
  await requireModule("promos");
  const tt = await getAdminT();
  const all = await prisma.promo.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { links: true } } },
  });
  const uses = await countPromoUses(all.map((p) => p.id));
  const now = new Date();
  // «Действуют сейчас»: включены, идёт период, остались места
  const running = (p: (typeof all)[number]) =>
    p.isActive && p.startsAt <= now && p.endsAt > now && !(p.maxUses != null && (uses.get(p.id) ?? 0) >= p.maxUses);
  const runningCount = all.filter(running).length;
  // На сайте — и действующие, и завершённые (раздел «Завершённые акции»)
  const shownCount = all.filter((p) => p.showOnSite && p.startsAt <= now && !showcaseBlockReason(p)).length;
  const requested = (await searchParams).show;
  const tab = requested === "all" || requested === "active" ? requested : runningCount > 0 ? "active" : "all";
  const promos = tab === "active" ? all.filter(running) : all;
  // Действующие и показанные в разделе «Акции» — в том порядке, в каком их видит покупатель
  const showcaseItems = all
    .filter((p) => running(p) && p.showOnSite && !showcaseBlockReason(p))
    .sort(compareShowcase)
    .map((p) => ({ id: p.id, name: p.name, pinned: p.showcasePinned, until: formatDate(p.endsAt) }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">{tt("Промо и скидки")}</h1>
        <Button asChild>
          <Link href="/admin/promos/new">
            <Plus className="h-4 w-4" /> {tt("Новое промо")}
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["active", tt("Действуют сейчас · {0}", { 0: runningCount })],
            ["all", tt("Все · {0}", { 0: all.length })],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/promos?show=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium",
              tab === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"
            )}
          >
            {label}
          </Link>
        ))}
        <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          {tt("На сайте в разделе «Акции»:")}{" "}{shownCount}
          <a href="/ru/promotions" target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            {tt("Открыть")}{" "}<ExternalLink className="size-3.5" />
          </a>
        </span>
      </div>

      {showcaseItems.length > 1 && <ShowcaseOrder items={showcaseItems} />}

      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tt("Название")}</TableHead>
              <TableHead>{tt("Тип / область")}</TableHead>
              <TableHead>{tt("Значение")}</TableHead>
              <TableHead>{tt("Период")}</TableHead>
              <TableHead>{tt("Заказов")}</TableHead>
              <TableHead>{tt("Статус")}</TableHead>
              <TableHead>{tt("Раздел «Акции»")}</TableHead>
              <TableHead className="text-right">{tt("Действия")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {promos.map((promo) => {
              const expired = promo.endsAt < now;
              const exhausted = promo.maxUses != null && (uses.get(promo.id) ?? 0) >= promo.maxUses;
              return (
                <TableRow key={promo.id}>
                  <TableCell className="font-medium">
                    {promo.name}
                    {(() => {
                      const d = promo.descriptions as Record<string, string> | null;
                      const text = d?.ru || d?.ro || "";
                      return text ? <div className="line-clamp-2 max-w-xs text-xs font-normal text-muted-foreground">{text}</div> : null;
                    })()}
                    {promo.code && (
                      <div className="text-xs text-muted-foreground">{tt("Код:")}{" "}{promo.code}</div>
                    )}
                    {promo.channel !== "ALL" && (
                      <Badge variant="outline" className="mt-1">{promo.channel === "SITE" ? tt("только сайт") : tt("только админка")}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {tt(TYPE_LABELS[promo.type])} / {tt(SCOPE_LABELS[promo.scope])}
                  </TableCell>
                  <TableCell>
                    {promo.type === "PERCENT" ? `${promo.value}%` : formatMoney(promo.value, "admin")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDate(promo.startsAt)} — {formatDate(promo.endsAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {uses.get(promo.id) ?? 0}
                    {promo.maxUses != null && <span className="text-muted-foreground"> / {promo.maxUses}</span>}
                    {promo.onePerPhone && <div className="text-xs text-muted-foreground">{tt("1 на номер")}</div>}
                    {promo.linkOnly && <div className="text-xs text-muted-foreground">{tt("только по ссылке")}</div>}
                    {promo._count.links > 0 && (
                      <div className="text-xs text-muted-foreground">{tt("ссылок:")}{" "}{promo._count.links}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={promo.isActive && !expired && !exhausted ? "success" : "outline"}>
                      {expired ? tt("Истекло") : exhausted ? tt("Лимит исчерпан") : promo.isActive ? tt("Активно") : tt("Выключено")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <PromoShowcaseToggle id={promo.id} shown={promo.showOnSite} blockedReason={showcaseBlockReason(promo)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end items-center gap-2">
                      <PromoToggle id={promo.id} isActive={promo.isActive} />
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/admin/promos/${promo.id}`}>{tt("Изменить")}</Link>
                      </Button>
                      <DeleteButton
                        action={deletePromo.bind(null, promo.id)}
                        confirmText={tt("Удалить промо «{0}»?", { 0: promo.name })}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {promos.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  {tab === "active" ? tt("Сейчас не действует ни одна акция") : tt("Промо ещё не созданы")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
