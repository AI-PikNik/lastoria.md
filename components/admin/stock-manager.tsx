"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck, History, Loader2, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { adjustStockItem, deleteStockItem, saveStockItem } from "@/lib/actions/stock";
import { formatQty, STOCK_UNITS, UNIT_LABELS, type StockUnitCode } from "@/lib/stock-calc";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";

export interface StockRow {
  id: string;
  name: string;
  section: string;
  unit: StockUnitCode;
  quantity: number;
  minQuantity: number | null;
  isActive: boolean;
  note: string;
  /** В скольких рецептах используется */
  recipes: number;
}

type Adjust = { item: StockRow; type: "RECEIPT" | "WRITE_OFF" | "INVENTORY" };

const ADJUST_TITLES: Record<Adjust["type"], string> = {
  RECEIPT: "Приход (поставка)",
  WRITE_OFF: "Списание (порча, свои нужды)",
  INVENTORY: "Инвентаризация: фактический остаток",
};

export function StockManager({ items, isAdmin, sections }: { items: StockRow[]; isAdmin: boolean; sections: string[] }) {
  const router = useRouter();
  const [adjust, setAdjust] = React.useState<Adjust | null>(null);
  const [editing, setEditing] = React.useState<StockRow | "new" | null>(null);
  const [query, setQuery] = React.useState("");
  const [showHidden, setShowHidden] = React.useState(false);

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
          <h2 className="border-b border-border bg-surface/60 px-4 py-2 text-sm font-semibold">{section}</h2>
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
                          if (!window.confirm(`Удалить «${item.name}»?`)) return;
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

      <Dialog open={adjust !== null} onOpenChange={(open) => !open && setAdjust(null)}>
        <DialogContent className="max-w-md">
          {adjust && (
            <AdjustForm
              key={`${adjust.item.id}-${adjust.type}`}
              adjust={adjust}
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

function AdjustForm({ adjust, onDone }: { adjust: Adjust; onDone: () => void }) {
  const { item, type } = adjust;
  const [amount, setAmount] = React.useState(type === "INVENTORY" ? String(item.quantity) : "");
  const [comment, setComment] = React.useState("");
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
        const result = await adjustStockItem(item.id, { type, amount, comment });
        setPending(false);
        if (!result.ok) {
          setError(result.fieldErrors?.amount ?? result.error ?? "Ошибка");
          return;
        }
        toast.success(`${item.name}: ${formatQty(after, item.unit)}`);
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
      <label className="block space-y-1 text-sm font-medium">
        Комментарий {type === "WRITE_OFF" ? "(причина)" : "(необязательно)"}
        <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={type === "RECEIPT" ? "Поставщик, накладная №…" : type === "WRITE_OFF" ? "Испортилось, на персонал…" : ""} />
      </label>
      <p className="text-sm">
        Станет: <b className="tabular-nums">{formatQty(after, item.unit)}</b>
      </p>
      <Button type="submit" size="lg" className="w-full" disabled={pending || amount.trim() === ""}>
        {pending && <Loader2 className="animate-spin" />} Записать
      </Button>
    </form>
  );
}

function ItemForm({ item, sections, onDone }: { item: StockRow | null; sections: string[]; onDone: () => void }) {
  const [v, setV] = React.useState({
    name: item?.name ?? "",
    section: item?.section ?? "",
    unit: item?.unit ?? ("KG" as StockUnitCode),
    minQuantity: item?.minQuantity != null ? String(item.minQuantity) : "",
    initialQuantity: "",
    isActive: item?.isActive ?? true,
    note: item?.note ?? "",
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((p) => ({ ...p, [key]: value }));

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
      <label className="block space-y-1 text-sm font-medium">
        Название
        <Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Моцарелла" aria-invalid={!!errors.name} />
        {errors.name && <span className="block text-xs text-destructive">{errors.name}</span>}
      </label>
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
      <label className="block space-y-1 text-sm font-medium">
        Заметка (поставщик, фасовка)
        <Input value={v.note} onChange={(e) => set("note", e.target.value)} />
      </label>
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
