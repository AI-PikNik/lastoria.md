"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck, History, Loader2, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { adjustStockItem, deleteStockItem, renameStockSection, saveStockItem } from "@/lib/actions/stock";
import { formatQty, STOCK_UNITS, suggestStockNames, UNIT_LABELS, type StockUnitCode } from "@/lib/stock-calc";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { SuggestInput } from "@/components/admin/suggest-input";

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
}) {
  const router = useRouter();
  const [adjust, setAdjust] = React.useState<Adjust | null>(null);
  const [editing, setEditing] = React.useState<StockRow | "new" | null>(null);
  const [query, setQuery] = React.useState("");
  const [showHidden, setShowHidden] = React.useState(false);
  const [renaming, setRenaming] = React.useState<string | null>(null);

  const visible = items.filter(
    (i) => (showHidden || i.isActive) && (!query.trim() || i.name.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const grouped = new Map<string, StockRow[]>();
  for (const item of visible) grouped.set(item.section || "Без раздела", [...(grouped.get(item.section || "Без раздела") ?? []), item]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && (
          <Button onClick={() => setEditing("new")}>
            <Plus /> Добавить позицию
          </Button>
        )}
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск позиции" className="max-w-xs" aria-label="Поиск позиции" />
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showHidden} onCheckedChange={setShowHidden} /> Показать скрытые
        </label>
      </div>

      {items.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-border-strong p-6 text-center text-sm text-muted-foreground">
          Склад пуст. {isAdmin ? "Добавьте ингредиенты и товары (мука, моцарелла, Coca-Cola 0,5…), затем укажите рецепты в карточках товаров." : "Позиции добавляет администратор."}
        </p>
      )}

      {[...grouped.entries()].map(([section, rows]) => (
        <section key={section} className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="flex items-center justify-between gap-2 border-b border-border bg-surface/60 px-4 py-1.5 text-sm font-semibold">
            {section}
            {isAdmin && section !== "Без раздела" && (
              <Button size="sm" variant="ghost" onClick={() => setRenaming(section)} aria-label={`Изменить раздел «${section}»`}>
                <Pencil /> Изменить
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
                      {!item.isActive && <Badge variant="outline">скрыта</Badge>}
                      {low && <Badge variant="destructive">ниже минимума</Badge>}
                      {item.recipes === 0 && <Badge variant="outline">нет в рецептах</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.minQuantity != null ? `минимум ${formatQty(item.minQuantity, item.unit)}` : "минимум не задан"}
                      {item.note && ` · ${item.note}`}
                    </p>
                  </div>
                  <span className={cn("min-w-24 text-right text-lg font-bold tabular-nums", low ? "text-destructive" : item.quantity < 0 && "text-destructive")}>
                    {formatQty(item.quantity, item.unit)}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="success" onClick={() => setAdjust({ item, type: "RECEIPT" })} title="Приход">
                      <Plus /> Приход
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setAdjust({ item, type: "WRITE_OFF" })} title="Списание">
                      <Minus /> Списать
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAdjust({ item, type: "INVENTORY" })} title="Инвентаризация">
                      <ClipboardCheck /> Факт
                    </Button>
                    <Link href={`/admin/stock?tab=journal&item=${item.id}`} className="inline-flex h-9 items-center rounded-md px-2 text-muted-foreground hover:bg-surface" title="Журнал позиции" aria-label="Журнал позиции">
                      <History className="size-4" />
                    </Link>
                    {isAdmin && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(item)} aria-label="Изменить позицию">
                        <Pencil />
                      </Button>
                    )}
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Удалить позицию"
                        onClick={async () => {
                          if (!(await askConfirm(`Удалить «${item.name}»?`))) return;
                          const result = await deleteStockItem(item.id);
                          if (!result.ok) toast.error(result.error);
                          else toast.success("Позиция удалена");
                          router.refresh();
                        }}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    )}
                  </div>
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

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg">
          {editing !== null && (
            <ItemForm
              item={editing === "new" ? null : editing}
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

function AdjustForm({
  adjust,
  onDone,
  suppliers,
  defaultSupplier,
  needsApproval,
  responsibleNames,
}: {
  adjust: Adjust;
  onDone: () => void;
  suppliers: string[];
  defaultSupplier: string;
  needsApproval: boolean;
  responsibleNames: string[];
}) {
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
        const result = await adjustStockItem(item.id, { type, amount, comment, supplier: type === "RECEIPT" ? supplier : "" });
        setPending(false);
        if (!result.ok) {
          setError(result.fieldErrors?.amount ?? result.error ?? "Ошибка");
          return;
        }
        if (result.pending) toast.success(`Заявка отправлена ответственному: ${item.name}`);
        else toast.success(`${item.name}: ${formatQty(after, item.unit)}`);
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{ADJUST_TITLES[type]}</DialogTitle>
        <DialogDescription>
          {item.name} · сейчас {formatQty(item.quantity, item.unit)}
        </DialogDescription>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        {type === "INVENTORY" ? "Фактически на складе" : "Количество"}, {UNIT_LABELS[item.unit]}
        <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-lg" aria-invalid={!!error} />
        {error && <span className="block text-xs text-destructive">{error}</span>}
      </label>
      {type === "RECEIPT" && (
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor="stock-supplier">Поставщик</label>
          <SuggestInput id="stock-supplier" value={supplier} onChange={setSupplier} values={suppliers} placeholder="Начните вводить — подскажем из прошлых поставок" />
        </div>
      )}
      <label className="block space-y-1 text-sm font-medium">
        Комментарий {type === "WRITE_OFF" ? "(причина)" : "(необязательно)"}
        <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={type === "RECEIPT" ? "Накладная №…" : type === "WRITE_OFF" ? "Испортилось, на персонал…" : ""} />
      </label>
      <p className="text-sm">
        Станет: <b className="tabular-nums">{formatQty(after, item.unit)}</b>
      </p>
      {needsApproval && (
        <p role="status" className="rounded-lg bg-accent/10 p-2.5 text-sm text-brick">
          Остаток изменится после подтверждения ответственным за склад{responsibleNames.length ? ` (${responsibleNames.join(", ")})` : ""}.
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending || amount.trim() === ""}>
        {pending && <Loader2 className="animate-spin" />} {needsApproval ? "Отправить на подтверждение" : "Записать"}
      </Button>
    </form>
  );
}

function ItemForm({
  item,
  sections,
  items,
  catalogNames,
  onUseExisting,
  onDone,
}: {
  item: StockRow | null;
  sections: string[];
  items: StockRow[];
  catalogNames: string[];
  onUseExisting: (item: StockRow) => void;
  onDone: () => void;
}) {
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
        const result = await saveStockItem(item?.id ?? null, v);
        setPending(false);
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          toast.error(result.error ?? "Ошибка");
          return;
        }
        toast.success("Позиция сохранена");
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{item ? "Позиция склада" : "Новая позиция склада"}</DialogTitle>
      </DialogHeader>
      <div className="relative space-y-1 text-sm font-medium">
        <label htmlFor="stock-item-name">Название</label>
        <Input
          id="stock-item-name"
          value={v.name}
          onChange={(e) => set("name", e.target.value)}
          onFocus={() => setNameFocused(true)}
          // задержка — чтобы успел сработать клик по подсказке
          onBlur={() => setTimeout(() => setNameFocused(false), 150)}
          placeholder="Моцарелла"
          autoComplete="off"
          aria-invalid={!!errors.name || !!hints.exact}
          aria-autocomplete="list"
        />
        {hints.exact && !errors.name && (
          <span className="block text-xs text-destructive">
            «{hints.exact.name}» уже есть на складе —{" "}
            <button type="button" className="font-semibold underline" onClick={() => onUseExisting(hints.exact!)}>
              сделать приход
            </button>
          </span>
        )}
        {errors.name && <span className="block text-xs text-destructive">{errors.name}</span>}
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
                      уже на складе: {formatQty(h.quantity, h.unit)}
                      {h.section && ` · ${h.section}`}
                      {!h.isActive && " · скрыта"}
                    </span>
                  </span>
                  {!item && <span className="shrink-0 text-xs font-semibold text-primary">Приход →</span>}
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
                    <span className="block text-xs text-muted-foreground">из каталога товаров</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{item ? "" : "шт"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-sm font-medium">
          Раздел
          <Input value={v.section} onChange={(e) => set("section", e.target.value)} list="stock-sections" placeholder="Сыры" />
          <datalist id="stock-sections">
            {sections.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Единица
          <NativeSelect value={v.unit} onChange={(e) => set("unit", e.target.value as StockUnitCode)} disabled={!!item}>
            {STOCK_UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABELS[u]}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      {item && <p className="-mt-2 text-xs text-muted-foreground">Единицу после создания не меняют — от неё зависят рецепты и журнал.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1 text-sm font-medium">
          Минимальный остаток
          <Input inputMode="decimal" value={v.minQuantity} onChange={(e) => set("minQuantity", e.target.value)} placeholder="напр. 3" aria-invalid={!!errors.minQuantity} />
          <span className="block text-xs font-normal text-muted-foreground">Ниже — «Пора закупить»</span>
        </label>
        {!item && (
          <label className="block space-y-1 text-sm font-medium">
            Сейчас на складе
            <Input inputMode="decimal" value={v.initialQuantity} onChange={(e) => set("initialQuantity", e.target.value)} placeholder="0" />
          </label>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[1fr_10rem]">
        <label className="block space-y-1 text-sm font-medium">
          Заметка (фасовка и т. п.)
          <Input value={v.note} onChange={(e) => set("note", e.target.value)} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Код в 1С
          <Input value={v.externalCode} onChange={(e) => set("externalCode", e.target.value)} maxLength={60} placeholder="00-000123" />
        </label>
      </div>
      <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
        Используется (выключите вместо удаления)
        <Switch checked={v.isActive} onCheckedChange={(on) => set("isActive", on)} />
      </label>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Сохранить
      </Button>
    </form>
  );
}

/** Переименовать раздел (или объединить с существующим) */
function SectionForm({ section, sections, onDone }: { section: string; sections: string[]; onDone: () => void }) {
  const [name, setName] = React.useState(section);
  const [pending, setPending] = React.useState(false);
  const merge = name.trim() !== section && sections.includes(name.trim());
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() && !(await askConfirm(`Убрать раздел «${section}»? Позиции останутся — «Без раздела».`))) return;
        setPending(true);
        const result = await renameStockSection(section, name);
        setPending(false);
        if (!result.ok) {
          toast.error(result.error ?? "Ошибка");
          return;
        }
        toast.success(result.count ? `Раздел изменён: позиций ${result.count}` : "Без изменений");
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Раздел «{section}»</DialogTitle>
        <DialogDescription>Новое название применится ко всем позициям раздела. Пусто — позиции окажутся «Без раздела».</DialogDescription>
      </DialogHeader>
      <label className="block space-y-1 text-sm font-medium">
        Название раздела
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} list="stock-sections-rename" maxLength={60} />
        <datalist id="stock-sections-rename">
          {sections.filter((s) => s !== section).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>
      {merge && <p className="text-sm text-muted-foreground">Раздел «{name.trim()}» уже есть — позиции будут объединены в нём.</p>}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Сохранить
      </Button>
    </form>
  );
}
