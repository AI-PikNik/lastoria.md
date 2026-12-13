"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { saveRecipe } from "@/lib/actions/stock";
import { UNIT_LABELS, type StockUnitCode } from "@/lib/stock-calc";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useAdminT } from "@/components/admin/admin-i18n";

interface StockOption {
  id: string;
  name: string;
  unit: StockUnitCode;
  section: string;
}

interface Line {
  key: string;
  stockItemId: string;
  quantity: string;
}

export interface RecipeLineRow {
  variantKey: string | null;
  stockItemId: string;
  quantity: number;
}

/**
 * Рецепт (техкарта) товара: расход складских позиций на одну штуку.
 * «Для всех вариантов» — базовый; у варианта можно задать свой — он заменит базовый.
 */
export function RecipeEditor({
  productId,
  variants,
  stockItems,
  lines,
  slice,
}: {
  productId: string;
  variants: { key: string; name: string }[];
  stockItems: StockOption[];
  lines: RecipeLineRow[];
  slice: { count: number } | null;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const tabs = [{ key: null as string | null, name: variants.length ? "Для всех вариантов" : "Рецепт" }, ...variants];
  const [tab, setTab] = React.useState<string | null>(null);
  const toLines = (variantKey: string | null): Line[] =>
    lines
      .filter((l) => l.variantKey === variantKey)
      .map((l, i) => ({ key: `${variantKey}-${i}`, stockItemId: l.stockItemId, quantity: String(l.quantity) }));
  const [draft, setDraft] = React.useState<Record<string, Line[]>>(() =>
    Object.fromEntries(tabs.map((t) => [t.key ?? "", toLines(t.key)]))
  );
  const [pending, setPending] = React.useState(false);
  const current = draft[tab ?? ""] ?? [];
  const unitOf = (id: string) => stockItems.find((s) => s.id === id)?.unit;

  const setCurrent = (next: Line[]) => setDraft((d) => ({ ...d, [tab ?? ""]: next }));

  const save = async () => {
    setPending(true);
    const result = await saveRecipe(productId, {
      variantKey: tab,
      lines: current.filter((l) => l.stockItemId).map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity })),
    });
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось сохранить рецепт"));
      return;
    }
    toast.success(tt("Рецепт сохранён"));
    router.refresh();
  };

  if (stockItems.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {tt("На складе ещё нет позиций.")}{" "}
        <Link href="/admin/stock" className="text-primary hover:underline">
          {tt("Добавьте ингредиенты на «Складе»")}
        </Link>
        {tt(", затем укажите здесь расход на одну штуку.")}
      </p>
    );
  }

  const sections = new Map<string, StockOption[]>();
  stockItems.forEach((s) => sections.set(s.section || "Без раздела", [...(sections.get(s.section || "Без раздела") ?? []), s]));

  return (
    <div className="space-y-4">
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const count = (draft[t.key ?? ""] ?? []).length;
            return (
              <button
                key={t.key ?? "base"}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "rounded-full border-2 px-3 py-1 text-sm font-semibold",
                  tab === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card"
                )}
              >
                {t.key === null ? tt(t.name) : t.name}
                {count > 0 && ` · ${count}`}
              </button>
            );
          })}
        </div>
      )}
      {tab !== null && current.length === 0 && (
        <p className="text-sm text-muted-foreground">{tt("Своего рецепта у варианта нет — списывается рецепт «Для всех вариантов».")}</p>
      )}

      <ul className="space-y-2">
        {current.map((line, index) => (
          <li key={line.key} className="flex flex-wrap items-center gap-2">
            <NativeSelect
              className="min-w-56"
              value={line.stockItemId}
              onChange={(e) => setCurrent(current.map((l, i) => (i === index ? { ...l, stockItemId: e.target.value } : l)))}
            >
              <option value="">{tt("— позиция склада —")}</option>
              {[...sections.entries()].map(([section, options]) => (
                <optgroup key={section} label={section}>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({tt(UNIT_LABELS[o.unit])})
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
            <div className="flex items-center gap-1.5">
              <Input
                className="w-28"
                inputMode="decimal"
                value={line.quantity}
                onChange={(e) => setCurrent(current.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)))}
                placeholder="0,150"
                aria-label={tt("Расход на 1 шт.")}
              />
              <span className="w-8 text-sm text-muted-foreground">{line.stockItemId ? tt(UNIT_LABELS[unitOf(line.stockItemId)!]) : ""}</span>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCurrent(current.filter((_, i) => i !== index))} aria-label={tt("Убрать строку")}>
              <Trash2 className="text-destructive" />
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setCurrent([...current, { key: `new-${Date.now()}`, stockItemId: "", quantity: "" }])}>
          <Plus /> {tt("Добавить ингредиент")}
        </Button>
        <Button type="button" onClick={save} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} {tt("Сохранить рецепт")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {tt("Расход — на одну штуку в единицах склада (0,150 кг = 150 г). Напиток для перепродажи: одна строка «1 шт».")}
        {slice && tt(" Кусок пиццы списывает 1/{0} рецепта «{1}».", { 0: slice.count, 1: tabs[0].name })}
      </p>
    </div>
  );
}
