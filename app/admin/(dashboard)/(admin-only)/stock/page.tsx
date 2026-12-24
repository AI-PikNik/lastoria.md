import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/auth-guard";
import { toNumber, formatDateTime } from "@/lib/format";
import { adminName } from "@/lib/admin-data";
import { parseVariants } from "@/lib/variants";
import { formatQty, portionsAvailable, recipeFor, round3, type RecipeLineLite, type StockUnitCode } from "@/lib/stock-calc";
import { cn } from "@/lib/utils";
import { isSuperAdmin } from "@/lib/roles";
import { getStockPolicy } from "@/lib/stock-approval";
import { MANUAL_STOCK_OPS, needsStockApproval, type ManualStockOp } from "@/lib/stock-calc";
import { ApprovalSettings, StockRequests, type StockRequestRow } from "@/components/admin/stock-requests";
import { StockManager, type StockRow } from "@/components/admin/stock-manager";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { StockMovementType } from "@/lib/generated/prisma/client";
import { getAdminT } from "@/lib/admin-i18n/server";
import { defaultWarehouseId, getWarehouses, warehouseBalances } from "@/lib/warehouses";
import { WarehousesManager } from "@/components/admin/warehouses-manager";

export const metadata = { title: "Склад" };

const TABS = [
  { key: "stock", label: "Остатки" },
  { key: "buy", label: "Закупить" },
  { key: "portions", label: "Хватит на" },
  { key: "journal", label: "Журнал" },
  { key: "requests", label: "Заявки" },
  { key: "warehouses", label: "Склады" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const MOVE_LABELS: Record<StockMovementType, string> = {
  RECEIPT: "Приход",
  WRITE_OFF: "Списание",
  INVENTORY: "Инвентаризация",
  ORDER: "Заказ",
  ORDER_RETURN: "Возврат",
  TRANSFER_OUT: "Перемещение →",
  UNIT_CHANGE: "Смена единицы",
  TRANSFER_IN: "Перемещение ←",
};

export default async function StockPage({ searchParams }: PageProps<"/admin/stock">) {
  const tt = await getAdminT();
  // Склад — администратор и менеджер зала; у оператора расход списывается автоматически по рецептам
  const me = await requireModule("stock");
  const params = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === params.tab) ? (params.tab as Tab) : "stock";
  const itemFilter = typeof params.item === "string" ? params.item : "";

  // Склад: из адреса, иначе склад заведения сотрудника, иначе основной
  const warehouses = await getWarehouses();
  const myLocation = await prisma.user.findUnique({ where: { id: me.id }, select: { location: { select: { warehouseId: true } } } });
  const requestedWh = typeof params.wh === "string" ? params.wh : "";
  const wh =
    warehouses.find((w) => w.id === requestedWh)?.id ??
    warehouses.find((w) => w.id === myLocation?.location?.warehouseId && w.isActive)?.id ??
    (await defaultWarehouseId());
  const whName = warehouses.find((w) => w.id === wh)?.name ?? "";
  const multi = warehouses.length > 1;
  const href = (next: Record<string, string>) => `/admin/stock?${new URLSearchParams({ tab, wh, ...next })}`;

  const [rows, balances] = await Promise.all([
    prisma.stockItem.findMany({
      orderBy: [{ section: "asc" }, { name: "asc" }],
      include: { _count: { select: { recipeLines: true } } },
    }),
    warehouseBalances(wh),
  ]);
  const items: StockRow[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    section: r.section ?? "",
    unit: r.unit,
    quantity: balances.get(r.id)?.quantity ?? 0,
    minQuantity: balances.get(r.id)?.minQuantity ?? null,
    isActive: r.isActive,
    note: r.note ?? "",
    externalCode: r.externalCode ?? "",
    recipes: r._count.recipeLines,
    // Своя выборка у каждого склада; при одном складе — все позиции
    inWarehouse: !multi || balances.has(r.id),
  }));
  const here = items.filter((i) => i.inWarehouse);
  const byId = new Map(items.map((i) => [i.id, i]));
  // Названия товаров каталога — подсказки для позиций «для перепродажи» (напитки и т. п.)
  const catalogNames =
    tab === "stock" && me.access.stock === "EDIT"
      ? (await prisma.product.findMany({ select: { slug: true, translations: true } })).map((p) => adminName(p.translations, p.slug))
      : [];
  const sections = [...new Set(items.map((i) => i.section).filter(Boolean))].sort();
  const lowCount = here.filter((i) => i.isActive && i.minQuantity != null && i.quantity < i.minQuantity).length;

  // Ответственный за учёт и заявки на подтверждение
  const policy = await getStockPolicy();
  const isResponsible = policy.responsibleIds.includes(me.id);
  const myApprovalTypes = MANUAL_STOCK_OPS.filter((op) => needsStockApproval(policy, me.id, op));
  const responsibleNames = policy.responsibleIds.length
    ? (await prisma.user.findMany({ where: { id: { in: policy.responsibleIds } }, select: { name: true } })).map((u) => u.name)
    : [];
  const requestRows = await prisma.stockRequest.findMany({
    // Смена единицы касается позиции на всех складах — видна с любого склада
    where: { OR: [{ warehouseId: wh }, { type: "UNIT_CHANGE" }], ...(tab === "requests" ? {} : { status: "PENDING" }) },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 200,
    include: { stockItem: { select: { name: true, unit: true } } },
  });
  const requests: StockRequestRow[] = requestRows.map((r) => ({
    id: r.id,
    itemName: r.stockItem.name,
    unit: r.stockItem.unit,
    type: r.type === "UNIT_CHANGE" ? "UNIT_CHANGE" : (r.type as ManualStockOp),
    amount: toNumber(r.amount),
    oldUnit: r.oldUnit,
    newUnit: r.newUnit,
    unitFactor: r.unitFactor != null ? toNumber(r.unitFactor) : null,
    quantityAtRequest: toNumber(r.quantityAtRequest),
    quantityNow: balances.get(r.stockItemId)?.quantity ?? 0,
    comment: r.comment,
    supplier: r.supplier,
    requestedById: r.requestedById,
    requestedByName: r.requestedByName,
    createdAt: r.createdAt.toISOString(),
    status: r.status,
    decidedByName: r.decidedByName,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
  }));
  const pendingCount = tab === "requests" ? requests.filter((r) => r.status === "PENDING").length : requests.length;

  // Поставщики — подсказки при приходе: сначала недавние; у позиции — её последний поставщик
  const [supplierRows, lastSuppliers] =
    tab === "stock"
      ? await Promise.all([
          prisma.stockMovement.groupBy({ by: ["supplier"], where: { supplier: { not: null } }, _max: { createdAt: true } }),
          prisma.stockMovement.findMany({
            where: { type: "RECEIPT", supplier: { not: null } },
            orderBy: { createdAt: "desc" },
            distinct: ["stockItemId"],
            select: { stockItemId: true, supplier: true },
          }),
        ])
      : [[], []];
  const suppliers = supplierRows
    .sort((a, b) => (b._max.createdAt?.getTime() ?? 0) - (a._max.createdAt?.getTime() ?? 0))
    .map((r) => r.supplier!)
    .filter(Boolean);
  const lastSupplier = Object.fromEntries(lastSuppliers.map((r) => [r.stockItemId, r.supplier ?? ""]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">
          {tt("Склад")}
          {multi && <span className="text-muted-foreground"> · {whName}</span>}
        </h1>
        <p className="text-sm text-muted-foreground">
          {tt("Остатки ингредиентов и товаров. При подтверждении заказа расход списывается по рецептам (блок «Рецепт» в карточке товара), при отмене — возвращается.")}
        </p>
      </div>

      {multi && tab !== "warehouses" && (
        <nav className="flex flex-wrap items-center gap-1.5" aria-label={tt("Склад")}>
          <span className="mr-1 text-sm text-muted-foreground">{tt("Склад:")}</span>
          {warehouses
            .filter((w) => w.isActive || w.id === wh)
            .map((w) => (
              <Link
                key={w.id}
                href={href({ wh: w.id })}
                aria-current={w.id === wh ? "page" : undefined}
                className={cn(
                  "rounded-md border px-3 py-1 text-sm font-medium",
                  w.id === wh ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:border-primary"
                )}
              >
                {w.name}
              </Link>
            ))}
        </nav>
      )}

      <nav className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href({ tab: t.key })}
            className={cn(
              "rounded-full border-2 px-4 py-1.5 text-sm font-semibold",
              tab === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card hover:border-primary"
            )}
          >
            {tt(t.label)}
            {t.key === "buy" && lowCount > 0 && <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-xs text-white">{lowCount}</span>}
            {t.key === "requests" && pendingCount > 0 && <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-xs text-white">{pendingCount}</span>}
          </Link>
        ))}
      </nav>

      {tab === "stock" && <StockRequests requests={requests} currentUserId={me.id} isResponsible={isResponsible} compact />}
      {tab === "stock" && (
        <StockManager
          items={items}
          isAdmin={me.access.stock === "EDIT"}
          sections={sections}
          catalogNames={catalogNames}
          suppliers={suppliers}
          lastSupplier={lastSupplier}
          approvalTypes={myApprovalTypes}
          responsibleNames={responsibleNames}
          warehouseId={wh}
          warehouses={warehouses}
          unitChangeNeedsApproval={policy.responsibleIds.length > 0 && !isResponsible}
        />
      )}
      {tab === "warehouses" && <WarehousesTab canEdit={me.access.stock === "EDIT"} />}
      {tab === "requests" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
          <StockRequests requests={requests} currentUserId={me.id} isResponsible={isResponsible} />
          <ApprovalSettings types={policy.approvalTypes} responsibleNames={responsibleNames} canEdit={isSuperAdmin(me.role)} />
        </div>
      )}
      {tab === "buy" && <BuyList items={here} />}
      {tab === "portions" && <Portions stock={new Map(here.map((i) => [i.id, i.quantity]))} />}
      {tab === "journal" && <Journal itemFilter={itemFilter} byId={byId} warehouseId={wh} baseHref={href({ tab: "journal", item: "" })} />}
    </div>
  );
}

/** Что закупить: позиции ниже минимума */
async function BuyList({ items }: { items: StockRow[] }) {
  const tt = await getAdminT();
  const low = items
    .filter((i) => i.isActive && i.minQuantity != null && i.quantity < i.minQuantity)
    .sort((a, b) => a.quantity / (a.minQuantity || 1) - b.quantity / (b.minQuantity || 1));
  const noMin = items.filter((i) => i.isActive && i.minQuantity == null).length;
  return (
    <div className="space-y-3">
      {low.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          {tt("Всё в норме: ни одна позиция не ниже минимума.")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tt("Позиция")}</TableHead>
                <TableHead className="text-right">{tt("Осталось")}</TableHead>
                <TableHead className="text-right">{tt("Минимум")}</TableHead>
                <TableHead className="text-right">{tt("До минимума")}</TableHead>
                <TableHead className="text-right">{tt("Запас ×2")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {low.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">
                    {i.name}
                    {i.note && <span className="block text-xs text-muted-foreground">{i.note}</span>}
                  </TableCell>
                  <TableCell className="text-right font-semibold text-destructive tabular-nums">{formatQty(i.quantity, i.unit, tt)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatQty(i.minQuantity!, i.unit, tt)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatQty(round3(i.minQuantity! - i.quantity), i.unit, tt)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatQty(round3(i.minQuantity! * 2 - i.quantity), i.unit, tt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {tt("«Запас ×2» — сколько докупить, чтобы остаток стал вдвое больше минимума.")}
        {noMin > 0 && tt(" У {0} позиций минимум не задан — они сюда не попадают.", { 0: noMin })} {tt("Оповещение «Пора закупить» приходит в Telegram и на e-mail сотрудникам, включившим его в «Мои уведомления».")}
      </p>
    </div>
  );
}

/** Сколько штук каждого товара можно приготовить из остатков */
async function Portions({ stock }: { stock: Map<string, number> }) {
  const tt = await getAdminT();
  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    include: { translations: true, recipeLines: true },
  });
  const rows = products.map((p) => {
    const lines: RecipeLineLite[] = p.recipeLines.map((l) => ({ productId: p.id, variantKey: l.variantKey, stockItemId: l.stockItemId, quantity: toNumber(l.quantity) }));
    const variants = parseVariants(p.variants);
    const options = variants.length
      ? variants.map((v) => ({ label: v.names.ru || v.key, portions: portionsAvailable(recipeFor(lines, p.id, v.key), stock) }))
      : [{ label: "", portions: portionsAvailable(recipeFor(lines, p.id, null), stock) }];
    const known = options.filter((o) => o.portions !== null);
    return { id: p.id, name: adminName(p.translations, p.slug), options, min: known.length ? Math.min(...known.map((o) => o.portions!)) : null };
  });
  const withRecipe = rows.filter((r) => r.min !== null).sort((a, b) => a.min! - b.min!);
  const without = rows.filter((r) => r.min === null);
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tt("Товар")}</TableHead>
              <TableHead className="text-right">{tt("Можно приготовить")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {withRecipe.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link href={`/admin/products/${r.id}#recipe`} className="font-medium text-primary hover:underline">
                    {r.name}
                  </Link>
                </TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex flex-wrap justify-end gap-1.5">
                    {r.options.map((o) => (
                      <Badge key={o.label} variant={o.portions === 0 ? "destructive" : (o.portions ?? 0) < 5 ? "warning" : "outline"}>
                        {o.label && `${o.label}: `}
                        {o.portions ?? "—"} {tt("шт.")}
                      </Badge>
                    ))}
                  </span>
                </TableCell>
              </TableRow>
            ))}
            {withRecipe.length === 0 && (
              <TableRow>
                <TableCell colSpan={2} className="py-6 text-center text-muted-foreground">
                  {tt("Ни у одного товара нет рецепта — откройте товар → блок «Рецепт».")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {without.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {tt("Без рецепта (со склада не списываются):")}{" "}
          {without.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ", "}
              <Link href={`/admin/products/${r.id}#recipe`} className="text-primary hover:underline">
                {r.name}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** Журнал движения (последние 300 записей) */
async function Journal({ itemFilter, byId, warehouseId, baseHref }: { itemFilter: string; byId: Map<string, StockRow>; warehouseId: string; baseHref: string }) {
  const tt = await getAdminT();
  const moves = await prisma.stockMovement.findMany({
    where: { warehouseId, ...(itemFilter ? { stockItemId: itemFilter } : {}) },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  const filtered = itemFilter ? byId.get(itemFilter) : null;
  return (
    <div className="space-y-3">
      {filtered && (
        <p className="text-sm">
          {tt("Позиция:")}{" "}<b>{filtered.name}</b> · <Link href={baseHref} className="text-primary hover:underline">{tt("все позиции")}</Link>
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tt("Когда")}</TableHead>
              <TableHead>{tt("Позиция")}</TableHead>
              <TableHead>{tt("Операция")}</TableHead>
              <TableHead className="text-right">{tt("Изменение")}</TableHead>
              <TableHead className="text-right">{tt("Остаток")}</TableHead>
              <TableHead>{tt("Кто / комментарий")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {moves.map((m) => {
              const item = byId.get(m.stockItemId);
              const unit = (item?.unit ?? "PCS") as StockUnitCode;
              const delta = toNumber(m.delta);
              return (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap text-sm">{formatDateTime(m.createdAt)}</TableCell>
                  <TableCell>{item?.name ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={m.type === "ORDER" || m.type === "WRITE_OFF" || m.type === "TRANSFER_OUT" ? "outline" : "secondary"}>{tt(MOVE_LABELS[m.type])}</Badge>
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", delta < 0 ? "text-destructive" : "text-success")}>
                    {m.type === "UNIT_CHANGE" ? "—" : `${delta > 0 ? "+" : ""}${formatQty(delta, unit, tt)}`}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatQty(toNumber(m.balanceAfter), unit, tt)}</TableCell>
                  <TableCell className="text-sm">
                    {m.userName && <span className="font-medium">{m.userName}</span>}
                    {m.supplier && <span className="text-muted-foreground"> {tt("· поставщик:")}{" "}{m.supplier}</span>}
                    {m.userName && m.comment && " · "}
                    {m.orderId ? (
                      <Link href={`/admin/orders/${m.orderId}`} className="text-primary hover:underline">
                        {m.comment}
                      </Link>
                    ) : (
                      m.comment
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {moves.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                  {tt("Движений пока нет")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Склады и привязка заведений */
async function WarehousesTab({ canEdit }: { canEdit: boolean }) {
  const [warehouses, locations] = await Promise.all([
    prisma.warehouse.findMany({
      orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { locations: true, balances: true } } },
    }),
    prisma.location.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, isActive: true, warehouseId: true } }),
  ]);
  return (
    <WarehousesManager
      canEdit={canEdit}
      warehouses={warehouses.map((w) => ({ id: w.id, name: w.name, isDefault: w.isDefault, isActive: w.isActive, locations: w._count.locations, items: w._count.balances }))}
      locations={locations.map((l) => ({ id: l.id, name: (l.name as Record<string, string>)?.ru || (l.name as Record<string, string>)?.ro || "—", isActive: l.isActive, warehouseId: l.warehouseId }))}
    />
  );
}
