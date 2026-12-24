"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRightLeft, ClipboardCheck, History, Loader2, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { addItemToWarehouse, adjustStockItem, changeStockUnit, deleteStockItem, removeItemFromWarehouse, renameStockSection, saveStockItem, transferStockItem } from "@/lib/actions/stock";
import { convertQty, formatQty, STOCK_UNITS, suggestedUnitFactor, suggestStockNames, UNIT_LABELS, type StockUnitCode } from "@/lib/stock-calc";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { SuggestInput } from "@/components/admin/suggest-input";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface StockRow {
  id: string;
  name: string;
  section: string;
  unit: StockUnitCode;
  quantity: number;
  minQuantity: number | null;
  isActive: boolean;
  note: string;
  /** Код в 1С */
  externalCode: string;
  /** В скольких рецептах используется */
  recipes: number;
  /** Позиция есть на этом складе (в его выборке) */
  inWarehouse: boolean;
}

type Adjust = { item: StockRow; type: "RECEIPT" | "WRITE_OFF" | "INVENTORY" };

const ADJUST_TITLES: Record<Adjust["type"], string> = {
  RECEIPT: "Приход (поставка)",
  WRITE_OFF: "Списание (порча, свои нужды)",
  INVENTORY: "Инвентаризация: фактический остаток",
};

export function StockManager({
  items,
  isAdmin,
  sections,
  catalogNames,
  suppliers = [],
  lastSupplier = {},
  approvalTypes = [],
  responsibleNames = [],
  warehouseId,
  warehouses = [],
  unitChangeNeedsApproval = false,
}: {
  items: StockRow[];
  isAdmin: boolean;
  sections: string[];
  catalogNames: string[];
  /** Ранее введённые поставщики (свежие первыми) — подсказки при приходе */
  suppliers?: string[];
  /** Последний поставщик позиции — подставляется в приход */
  lastSupplier?: Record<string, string>;
  /** Операции, которые у этого сотрудника идут на подтверждение ответственному */
  approvalTypes?: ("RECEIPT" | "WRITE_OFF" | "INVENTORY")[];
  responsibleNames?: string[];
  /** Склад, остатки которого показаны (операции — на нём) */
  warehouseId: string;
  /** Все склады — для перемещения */
  warehouses?: { id: string; name: string; isActive: boolean }[];
  /** Смена единицы у позиции с историей уйдёт на подтверждение ответственному */
  unitChangeNeedsApproval?: boolean;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [adjust, setAdjust] = React.useState<Adjust | null>(null);
  const [transfer, setTransfer] = React.useState<StockRow | null>(null);
  const targets = warehouses.filter((w) => w.isActive && w.id !== warehouseId);
  const multi = warehouses.length > 1;
  const [editing, setEditing] = React.useState<StockRow | "new" | null>(null);
  const [query, setQuery] = React.useState("");
  const [showHidden, setShowHidden] = React.useState(false);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  // Позиции других складов — по переключателю (у каждого склада своя выборка)
  const [showOthers, setShowOthers] = React.useState(false);
  const othersCount = items.filter((i) => !i.inWarehouse && i.isActive).length;

  const visible = items.filter(
    (i) =>
      (i.inWarehouse || showOthers) &&
      (showHidden || i.isActive) &&
      (!query.trim() || i.name.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const addHere = async (item: StockRow) => {
    const result = await addItemToWarehouse(item.id, warehouseId);
    if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
    else toast.success(tt("«{0}» добавлена на этот склад", { 0: item.name }));
    router.refresh();
  };
  const grouped = new Map<string, StockRow[]>();
  for (const item of visible) grouped.set(item.section || "Без раздела", [...(grouped.get(item.section || "Без раздела") ?? []), item]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && (
          <Button onClick={() => setEditing("new")}>
            <Plus /> {tt("Добавить позицию")}
          </Button>
        )}
        <Input data-view-ok value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt("Поиск позиции")} className="max-w-xs" aria-label={tt("Поиск позиции")} />
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showHidden} onCheckedChange={setShowHidden} /> {tt("Показать скрытые")}
        </label>
        {multi && othersCount > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={showOthers} onCheckedChange={setShowOthers} /> {tt("Позиции других складов ({0})", { 0: othersCount })}
          </label>
        )}
      </div>

      {items.length > 0 && !items.some((i) => i.inWarehouse) && !showOthers && (
        <p className="rounded-xl border-2 border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          {tt("На этом складе пока нет позиций. Добавьте новую или включите «Позиции других складов» и добавьте нужные сюда.")}
        </p>
      )}

      {items.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          {tt("Склад пуст.")}{" "}{isAdmin ? tt("Добавьте ингредиенты и товары (мука, моцарелла, Coca-Cola 0,5…), затем укажите рецепты в карточках товаров.") : tt("Позиции добавляет администратор.")}
        </p>
      )}

      {[...grouped.entries()].map(([section, rows]) => (
        <section key={section} className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="flex items-center justify-between gap-2 border-b border-border bg-surface/60 px-4 py-1.5 text-sm font-semibold">
            {section}
            {isAdmin && section !== "Без раздела" && (
              <Button size="sm" variant="ghost" onClick={() => setRenaming(section)} aria-label={tt("Изменить раздел «{0}»", { 0: section })}>
                <Pencil /> {tt("Изменить")}
              </Button>
            )}
          </h2>
          <ul className="divide-y divide-border">
            {rows.map((item) => {
              const low = item.minQuantity != null && item.quantity < item.minQuantity;
              return (
                <li key={item.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", low && "bg-destructive/5")}>
                  <div className="min-w-48 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {item.name}
                      {!item.inWarehouse && <Badge variant="outline">{tt("нет на этом складе")}</Badge>}
                      {!item.isActive && <Badge variant="outline">{tt("скрыта")}</Badge>}
                      {low && <Badge variant="destructive">{tt("ниже минимума")}</Badge>}
                      {item.recipes === 0 && <Badge variant="outline">{tt("нет в рецептах")}</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.minQuantity != null ? tt("минимум {0}", { 0: formatQty(item.minQuantity, item.unit, tt) }) : tt("минимум не задан")}
                      {item.note && ` · ${item.note}`}
                    </p>
                  </div>
                  {!item.inWarehouse ? (
                    isAdmin && (
                      <Button size="sm" variant="outline" onClick={() => addHere(item)}>
                        <Plus /> {tt("Добавить на этот склад")}
                      </Button>
                    )
                  ) : (
                  <>
                  <span className={cn("min-w-24 text-right text-lg font-bold tabular-nums", low ? "text-destructive" : item.quantity < 0 && "text-destructive")}>
                    {formatQty(item.quantity, item.unit, tt)}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="success" onClick={() => setAdjust({ item, type: "RECEIPT" })} title={tt("Приход")}>
                      <Plus /> {tt("Приход")}
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setAdjust({ item, type: "WRITE_OFF" })} title={tt("Списание")}>
                      <Minus /> {tt("Списать")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAdjust({ item, type: "INVENTORY" })} title={tt("Инвентаризация")}>
                      <ClipboardCheck /> {tt("Факт")}
                    </Button>
                    {targets.length > 0 && (
                      <Button size="sm" variant="outline" onClick={() => setTransfer(item)} title={tt("Переместить на другой склад")}>
                        <ArrowRightLeft /> {tt("Переместить")}
                      </Button>
                    )}
                    <Link href={`/admin/stock?tab=journal&wh=${warehouseId}&item=${item.id}`} className="inline-flex h-9 items-center rounded-md px-2 text-muted-foreground hover:bg-surface" title={tt("Журнал позиции")} aria-label={tt("Журнал позиции")}>
                      <History className="size-4" />
                    </Link>
                    {isAdmin && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(item)} aria-label={tt("Изменить позицию")}>
                        <Pencil />
                      </Button>
                    )}
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={tt("Удалить позицию")}
                        onClick={async () => {
                          if (!(await askConfirm(tt("Удалить «{0}»?", { 0: item.name })))) return;
                          const result = await deleteStockItem(item.id);
                          if (!result.ok) toast.error(tt(result.error));
                          else toast.success(tt("Позиция удалена"));
                          router.refresh();
                        }}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    )}
                  </div>
                  </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
        <DialogContent className="max-w-md">
          {renaming !== null && (
            <SectionForm
              key={renaming}
              section={renaming}
              sections={sections}
              onDone={() => {
                setRenaming(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={adjust !== null} onOpenChange={(open) => !open && setAdjust(null)}>
        <DialogContent className="max-w-md">
          {adjust && (
            <AdjustForm
              key={`${adjust.item.id}-${adjust.type}`}
              adjust={adjust}
              warehouseId={warehouseId}
              suppliers={suppliers}
              defaultSupplier={lastSupplier[adjust.item.id] ?? ""}
              needsApproval={approvalTypes.includes(adjust.type)}
              responsibleNames={responsibleNames}
              onDone={() => {
                setAdjust(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={transfer !== null} onOpenChange={(open) => !open && setTransfer(null)}>
        <DialogContent className="max-w-md">
          {transfer && (
            <TransferForm
              key={transfer.id}
              item={transfer}
              from={warehouseId}
              fromName={warehouses.find((w) => w.id === warehouseId)?.name ?? ""}
              targets={targets}
              onDone={() => {
                setTransfer(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg">
          {editing !== null && (
            <ItemForm
              item={editing === "new" ? null : editing}
              warehouseId={warehouseId}
              multiWarehouse={multi}
              warehouses={warehouses}
              unitChangeNeedsApproval={unitChangeNeedsApproval}
              responsibleNames={responsibleNames}
              sections={sections}
              items={items}
              catalogNames={catalogNames}
              onUseExisting={(existing) => {
                setEditing(null);
                setAdjust({ item: existing, type: "RECEIPT" });
              }}
              onDone={() => {
                setEditing(null);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Перемещение позиции на другой склад */
function TransferForm({
  item,
  from,
  fromName,
  targets,
  onDone,
}: {
  item: StockRow;
  from: string;
  fromName: string;
  targets: { id: string; name: string }[];
  onDone: () => void;
}) {
  const tt = useAdminT();
  const [to, setTo] = React.useState(targets[0]?.id ?? "");
  const [amount, setAmount] = React.useState("");
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const value = Number(amount.replace(",", "."));
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const result = await transferStockItem(item.id, { from, to, amount, comment });
        setPending(false);
        if (!result.ok) {
          setError(tt(result.fieldErrors?.amount ?? result.error ?? "Ошибка"));
          return;
        }
        toast.success(tt("Перемещено: {0} {1}", { 0: formatQty(value, item.unit, tt), 1: item.name }));
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{tt("Перемещение на другой склад")}</DialogTitle>
        <DialogDescription>
          {item.name} {tt("· на складе «{0}»:", { 0: fromName })}{" "}{formatQty(item.quantity, item.unit, tt)}
        </DialogDescription>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Куда")}
        <NativeSelect value={to} onChange={(e) => setTo(e.target.value)}>
          {targets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Количество")}, {tt(UNIT_LABELS[item.unit])}
        <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-lg" aria-invalid={!!error} />
        {error && <span className="block text-xs text-destructive">{tt(error)}</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Комментарий")}{" "}{tt("(необязательно)")}
        <Input value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      {Number.isFinite(value) && value > 0 && (
        <p className="text-sm">
          {tt("Останется на «{0}»:", { 0: fromName })}{" "}<b className="tabular-nums">{formatQty(item.quantity - value, item.unit, tt)}</b>
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending || !to || !(value > 0)}>
        {pending && <Loader2 className="animate-spin" />} {tt("Переместить")}
      </Button>
    </form>
  );
}

function AdjustForm({
  adjust,
  warehouseId,
  onDone,
  suppliers,
  defaultSupplier,
  needsApproval,
  responsibleNames,
}: {
  adjust: Adjust;
  warehouseId: string;
  onDone: () => void;
  suppliers: string[];
  defaultSupplier: string;
  needsApproval: boolean;
  responsibleNames: string[];
}) {
  const tt = useAdminT();
  const { item, type } = adjust;
  const [amount, setAmount] = React.useState(type === "INVENTORY" ? String(item.quantity) : "");
  const [comment, setComment] = React.useState("");
  const [supplier, setSupplier] = React.useState(defaultSupplier);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const value = Number(amount.replace(",", "."));
  const after = Number.isFinite(value)
    ? type === "RECEIPT" ? item.quantity + value : type === "WRITE_OFF" ? item.quantity - value : value
    : item.quantity;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const result = await adjustStockItem(item.id, { type, amount, comment, supplier: type === "RECEIPT" ? supplier : "" }, warehouseId);
        setPending(false);
        if (!result.ok) {
          setError(tt(result.fieldErrors?.amount ?? result.error ?? "Ошибка"));
          return;
        }
        if (result.pending) toast.success(tt("Заявка отправлена ответственному: {0}", { 0: item.name }));
        else toast.success(`${item.name}: ${formatQty(after, item.unit, tt)}`);
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{tt(ADJUST_TITLES[type])}</DialogTitle>
        <DialogDescription>
          {item.name} {tt("· сейчас")}{" "}{formatQty(item.quantity, item.unit, tt)}
        </DialogDescription>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        {type === "INVENTORY" ? tt("Фактически на складе") : tt("Количество")}, {tt(UNIT_LABELS[item.unit])}
        <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-lg" aria-invalid={!!error} />
        {error && <span className="block text-xs text-destructive">{tt(error)}</span>}
      </label>
      {type === "RECEIPT" && (
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor="stock-supplier">{tt("Поставщик")}</label>
          <SuggestInput id="stock-supplier" value={supplier} onChange={setSupplier} values={suppliers} placeholder={tt("Начните вводить — подскажем из прошлых поставок")} />
        </div>
      )}
      <label className="block space-y-1 text-sm font-medium">
        {tt("Комментарий")}{" "}{type === "WRITE_OFF" ? tt("(причина)") : tt("(необязательно)")}
        <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={type === "RECEIPT" ? tt("Накладная №…") : type === "WRITE_OFF" ? tt("Испортилось, на персонал…") : ""} />
      </label>
      <p className="text-sm">
        {tt("Станет:")}{" "}<b className="tabular-nums">{formatQty(after, item.unit, tt)}</b>
      </p>
      {needsApproval && (
        <p role="status" className="rounded-lg bg-accent/10 p-2.5 text-sm text-brick">
          {tt("Остаток изменится после подтверждения ответственным за склад")}{responsibleNames.length ? ` (${responsibleNames.join(", ")})` : ""}.
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending || amount.trim() === ""}>
        {pending && <Loader2 className="animate-spin" />} {needsApproval ? tt("Отправить на подтверждение") : tt("Записать")}
      </Button>
    </form>
  );
}

function ItemForm({
  item,
  warehouseId,
  multiWarehouse,
  warehouses,
  unitChangeNeedsApproval,
  responsibleNames,
  sections,
  items,
  catalogNames,
  onUseExisting,
  onDone,
}: {
  item: StockRow | null;
  warehouseId: string;
  multiWarehouse: boolean;
  warehouses: { id: string; name: string; isActive: boolean }[];
  unitChangeNeedsApproval: boolean;
  responsibleNames: string[];
  sections: string[];
  items: StockRow[];
  catalogNames: string[];
  onUseExisting: (item: StockRow) => void;
  onDone: () => void;
}) {
  const tt = useAdminT();
  const [v, setV] = React.useState({
    name: item?.name ?? "",
    section: item?.section ?? "",
    unit: item?.unit ?? ("KG" as StockUnitCode),
    minQuantity: item?.minQuantity != null ? String(item.minQuantity) : "",
    initialQuantity: "",
    isActive: item?.isActive ?? true,
    note: item?.note ?? "",
    externalCode: item?.externalCode ?? "",
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  // Новая позиция: на каком складе начальный остаток и минимум
  const [targetWh, setTargetWh] = React.useState(warehouseId);
  const whName = warehouses.find((w) => w.id === (item ? warehouseId : targetWh))?.name ?? "";
  const [unitOpen, setUnitOpen] = React.useState(false);
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((p) => ({ ...p, [key]: value }));
  const [nameFocused, setNameFocused] = React.useState(false);
  const others = item ? items.filter((i) => i.id !== item.id) : items;
  const hints = suggestStockNames(v.name, others, catalogNames);
  const showHints = nameFocused && (hints.existing.length > 0 || hints.catalog.length > 0);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const result = await saveStockItem(item?.id ?? null, v, item ? warehouseId : targetWh);
        setPending(false);
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          toast.error(tt(result.error ?? "Ошибка"));
          return;
        }
        toast.success(tt("Позиция сохранена"));
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{item ? tt("Позиция склада") : tt("Новая позиция склада")}</DialogTitle>
      </DialogHeader>
      {/* Склад: остаток и минимум — свои у каждого склада, остальное — общее */}
      {!item && multiWarehouse ? (
        <label className="block space-y-1 rounded-lg bg-surface/60 p-3 text-sm font-medium">
          {tt("Склад")}
          <NativeSelect value={targetWh} onChange={(e) => setTargetWh(e.target.value)}>
            {warehouses
              .filter((w) => w.isActive || w.id === warehouseId)
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </NativeSelect>
          <span className="block text-xs font-normal text-muted-foreground">
            {tt("Позиция появится только на этом складе — с начальным остатком и минимумом. На другой склад её можно добавить позже; рецепты общие.")}
          </span>
        </label>
      ) : (
        <p className="rounded-lg bg-surface/60 p-3 text-sm">
          {tt("Склад:")}{" "}<b>{whName}</b>
          <span className="block text-xs text-muted-foreground">
            {multiWarehouse
              ? tt("Остаток и минимум — для этого склада. Название, раздел и единица — общие для всех складов.")
              : tt("Остаток и минимум — для этого склада. Если складов станет несколько, у каждого будет своя выборка позиций.")}
          </span>
        </p>
      )}
      <div className="relative space-y-1 text-sm font-medium">
        <label htmlFor="stock-item-name">{tt("Название")}</label>
        <Input
          id="stock-item-name"
          value={v.name}
          onChange={(e) => set("name", e.target.value)}
          onFocus={() => setNameFocused(true)}
          // задержка — чтобы успел сработать клик по подсказке
          onBlur={() => setTimeout(() => setNameFocused(false), 150)}
          placeholder={tt("Моцарелла")}
          autoComplete="off"
          aria-invalid={!!errors.name || !!hints.exact}
          aria-autocomplete="list"
        />
        {hints.exact && !errors.name && (
          <span className="block text-xs text-destructive">
            «{hints.exact.name}{tt("» уже есть на складе —")}{" "}
            <button type="button" className="font-semibold underline" onClick={() => onUseExisting(hints.exact!)}>
              {tt("сделать приход")}
            </button>
          </span>
        )}
        {errors.name && <span className="block text-xs text-destructive">{tt(errors.name)}</span>}
        {showHints && (
          <ul role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border-2 border-border-strong bg-card py-1 font-normal shadow-lg">
            {hints.existing.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-surface"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => (item ? set("name", h.name) : onUseExisting(h))}
                >
                  <span>
                    {h.name}
                    <span className="block text-xs text-muted-foreground">
                      {h.inWarehouse ? <>{tt("уже на складе:")}{" "}{formatQty(h.quantity, h.unit, tt)}</> : tt("есть на другом складе — приход добавит её сюда")}
                      {h.section && ` · ${h.section}`}
                      {!h.isActive && tt(" · скрыта")}
                    </span>
                  </span>
                  {!item && <span className="shrink-0 text-xs font-semibold text-primary">{tt("Приход →")}</span>}
                </button>
              </li>
            ))}
            {hints.catalog.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-surface"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setV((p) => ({ ...p, name, unit: item ? p.unit : "PCS" }));
                    setNameFocused(false);
                  }}
                >
                  <span>
                    {name}
                    <span className="block text-xs text-muted-foreground">{tt("из каталога товаров")}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{item ? "" : tt("шт")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-sm font-medium">
          {tt("Раздел")}
          {/* Свои подсказки вместо встроенного datalist: на Android встроенный список «залипает» поверх формы */}
          <SuggestInput id="stock-item-section" value={v.section} onChange={(x) => set("section", x)} values={sections} placeholder={tt("Сыры")} maxLength={60} />
          <span className="block text-xs font-normal text-muted-foreground">{tt("Выберите из подсказок или впишите новый")}</span>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {tt("Единица")}
          <NativeSelect value={v.unit} onChange={(e) => set("unit", e.target.value as StockUnitCode)} disabled={!!item}>
            {STOCK_UNITS.map((u) => (
              <option key={u} value={u}>
                {tt(UNIT_LABELS[u])}
              </option>
            ))}
          </NativeSelect>
          {item && !unitOpen && (
            <button type="button" className="block text-xs font-semibold text-primary underline" onClick={() => setUnitOpen(true)}>
              {tt("Изменить единицу")}
            </button>
          )}
        </label>
      </div>
      {item && unitOpen && (
        <UnitChangePanel
          item={item}
          needsApproval={unitChangeNeedsApproval}
          responsibleNames={responsibleNames}
          onCancel={() => setUnitOpen(false)}
          onDone={onDone}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-sm font-medium">
          {tt("Минимальный остаток")}
          <Input inputMode="decimal" value={v.minQuantity} onChange={(e) => set("minQuantity", e.target.value)} placeholder={tt("напр. 3")} aria-invalid={!!errors.minQuantity} />
          <span className="block text-xs font-normal text-muted-foreground">
            {multiWarehouse ? tt("Для этого склада; ниже — «Пора закупить»") : tt("Ниже — «Пора закупить»")}
          </span>
        </label>
        {!item && (
          <label className="block space-y-1 text-sm font-medium">
            {multiWarehouse ? tt("Сейчас на этом складе") : tt("Сейчас на складе")}
            <Input inputMode="decimal" value={v.initialQuantity} onChange={(e) => set("initialQuantity", e.target.value)} placeholder="0" />
          </label>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[1fr_10rem]">
        <label className="block space-y-1 text-sm font-medium">
          {tt("Заметка")}
          <Input value={v.note} onChange={(e) => set("note", e.target.value)} placeholder={tt("фасовка, особенности")} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {tt("Код в 1С")}
          <Input value={v.externalCode} onChange={(e) => set("externalCode", e.target.value)} maxLength={60} placeholder="00-000123" />
        </label>
      </div>
      <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
        {tt("Используется (выключите вместо удаления)")}
        <Switch checked={v.isActive} onCheckedChange={(on) => set("isActive", on)} />
      </label>
      {item && multiWarehouse && item.inWarehouse && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
          <span>
            {tt("Убрать позицию из выборки склада «{0}»", { 0: whName })}
            <span className="block text-xs text-muted-foreground">{tt("Только с нулевым остатком. На других складах позиция останется.")}</span>
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={async () => {
              if (!(await askConfirm(tt("Убрать «{0}» со склада «{1}»?", { 0: item.name, 1: whName })))) return;
              const result = await removeItemFromWarehouse(item.id, warehouseId);
              if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
              else {
                toast.success(tt("Позиция убрана с этого склада"));
                onDone();
              }
            }}
          >
            {tt("Убрать со склада")}
          </Button>
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} {tt("Сохранить")}
      </Button>
    </form>
  );
}

/**
 * Смена единицы (ошибка при создании: шт вместо кг и т. п.). Количества пересчитываются
 * множителем на всех складах, в рецептах и журнале. Если назначен ответственный за склад,
 * у позиции с историей изменение уходит ему на подтверждение.
 */
function UnitChangePanel({
  item,
  needsApproval,
  responsibleNames,
  onCancel,
  onDone,
}: {
  item: StockRow;
  needsApproval: boolean;
  responsibleNames: string[];
  onCancel: () => void;
  onDone: () => void;
}) {
  const tt = useAdminT();
  const firstOther = STOCK_UNITS.find((u) => u !== item.unit)!;
  const [unit, setUnit] = React.useState<StockUnitCode>(firstOther);
  const [factor, setFactor] = React.useState(String(suggestedUnitFactor(item.unit, firstOther)).replace(".", ","));
  const [comment, setComment] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  const f = Number(factor.replace(",", "."));
  const valid = f > 0 && comment.trim().length >= 3;

  const submit = async () => {
    if (!valid) {
      setErrors({ ...(f > 0 ? {} : { factor: "Больше нуля" }), ...(comment.trim().length >= 3 ? {} : { comment: "Укажите причину — минимум 3 символа" }) });
      return;
    }
    if (!needsApproval && !(await askConfirm(tt("Сменить единицу «{0}»: {1} → {2}? Остатки, минимумы, рецепты и журнал пересчитаются.", { 0: item.name, 1: tt(UNIT_LABELS[item.unit]), 2: tt(UNIT_LABELS[unit]) })))) return;
    setPending(true);
    const result = await changeStockUnit(item.id, { unit, factor: f, comment });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error ?? "Ошибка"));
      return;
    }
    toast.success(result.pending ? tt("Заявка отправлена ответственному за склад") : tt("Единица изменена"));
    onDone();
  };

  // Панель внутри формы позиции: Enter не должен сохранять всю позицию
  const enterSubmits = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <div className="space-y-3 rounded-lg border-2 border-primary/40 bg-surface/60 p-3 text-sm">
      <p className="font-semibold">{tt("Изменить единицу")}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 font-medium">
          {tt("Новая единица")}
          <NativeSelect
            value={unit}
            onChange={(e) => {
              const next = e.target.value as StockUnitCode;
              setUnit(next);
              setFactor(String(suggestedUnitFactor(item.unit, next)).replace(".", ","));
            }}
            aria-invalid={!!errors.unit}
          >
            {STOCK_UNITS.filter((u) => u !== item.unit).map((u) => (
              <option key={u} value={u}>
                {tt(UNIT_LABELS[u])}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="block space-y-1 font-medium">
          {tt("1 {0} = … {1}", { 0: tt(UNIT_LABELS[item.unit]), 1: tt(UNIT_LABELS[unit]) })}
          <Input inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} onKeyDown={enterSubmits} aria-invalid={!!errors.factor} />
          {errors.factor && <span className="block text-xs text-destructive">{tt(errors.factor)}</span>}
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {f === 1
          ? tt("Множитель 1 — единица была выбрана по ошибке, числа останутся прежними.")
          : tt("Остатки, минимумы, рецепты и записи журнала умножатся на этот множитель.")}
        {f > 0 && (
          <>
            {" "}
            {tt("На этом складе:")}{" "}
            <b className="tabular-nums">
              {formatQty(item.quantity, item.unit, tt)} → {formatQty(convertQty(item.quantity, f), unit, tt)}
            </b>
          </>
        )}
      </p>
      <label className="block space-y-1 font-medium">
        {tt("Причина")}
        <Input value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={enterSubmits} maxLength={300} placeholder={tt("Например: при создании выбрали шт вместо кг")} aria-invalid={!!errors.comment} />
        {errors.comment && <span className="block text-xs text-destructive">{tt(errors.comment)}</span>}
      </label>
      {needsApproval && (
        <p className="text-xs text-muted-foreground">
          {tt("Если по позиции уже были движения или она есть в рецептах, изменение уйдёт на подтверждение ответственному за склад:")}{" "}
          {responsibleNames.join(", ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={submit} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {needsApproval ? tt("Изменить или отправить на подтверждение") : tt("Изменить единицу")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {tt("Отмена")}
        </Button>
      </div>
    </div>
  );
}

/** Переименовать раздел (или объединить с существующим) */
function SectionForm({ section, sections, onDone }: { section: string; sections: string[]; onDone: () => void }) {
  const tt = useAdminT();
  const [name, setName] = React.useState(section);
  const [pending, setPending] = React.useState(false);
  const merge = name.trim() !== section && sections.includes(name.trim());
  // Удалить раздел: позиции остаются, но «Без раздела»
  const remove = async () => {
    if (!(await askConfirm(tt("Удалить раздел «{0}»? Позиции не удаляются — они окажутся «Без раздела».", { 0: section })))) return;
    setPending(true);
    const result = await renameStockSection(section, "");
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Ошибка"));
      return;
    }
    toast.success(tt("Раздел удалён"));
    onDone();
  };
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) {
          await remove();
          return;
        }
        setPending(true);
        const result = await renameStockSection(section, name);
        setPending(false);
        if (!result.ok) {
          toast.error(tt(result.error ?? "Ошибка"));
          return;
        }
        toast.success(tt(result.count ? `Раздел изменён: позиций ${result.count}` : "Без изменений"));
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{tt("Раздел «")}{section}»</DialogTitle>
        <DialogDescription>{tt("Переименуйте раздел или перенесите его позиции в другой раздел. Сами позиции не меняются.")}</DialogDescription>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        {tt("Новое название")}
        <SuggestInput id="stock-section-rename" value={name} onChange={setName} values={sections.filter((s) => s !== section)} maxLength={60} />
        <span className="block text-xs font-normal text-muted-foreground">
          {tt("Впишите новое название или выберите существующий раздел из подсказок — позиции перейдут в него.")}
        </span>
      </label>
      {merge && <p className="text-sm text-muted-foreground">{tt("Раздел «")}{name.trim()}{tt("» уже есть — позиции будут объединены в нём.")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {tt("Сохранить")}
        </Button>
        <Button type="button" variant="ghost" className="text-destructive" onClick={remove} disabled={pending}>
          <Trash2 /> {tt("Удалить раздел")}
        </Button>
      </div>
    </form>
  );
}
