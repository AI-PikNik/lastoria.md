"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface PickerOption {
  id: string;
  name: string;
  /** Подпись группы (для товаров — их группа меню; для типов — какие группы в него входят) */
  group?: string;
  hint?: string;
  muted?: boolean;
}

/**
 * Выбор целей акции: поиск, разбивка по группам, «выбрать всю группу»,
 * выбранное — сверху плашками (снимается крестиком). Удобно при сотне товаров.
 */
export function PromoTargetPicker({
  options,
  value,
  onChange,
  searchPlaceholder = "Поиск",
}: {
  options: PickerOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  searchPlaceholder?: string;
}) {
  const tt = useAdminT();
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();
  const selected = new Set(value);
  const byId = new Map(options.map((o) => [o.id, o]));
  const visible = options.filter((o) => !q || o.name.toLowerCase().includes(q) || o.group?.toLowerCase().includes(q));
  const groups = new Map<string, PickerOption[]>();
  for (const o of visible) groups.set(o.group ?? "", [...(groups.get(o.group ?? "") ?? []), o]);

  const toggle = (id: string) => onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  const setGroup = (items: PickerOption[], on: boolean) => {
    const ids = new Set(items.map((i) => i.id));
    onChange(on ? [...new Set([...value, ...ids])] : value.filter((v) => !ids.has(v)));
  };

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{tt("Выбрано:")}{" "}{value.length}</span>
          {value.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => toggle(id)}
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs hover:bg-primary/20"
              aria-label={tt("Убрать: {0}", { 0: byId.get(id)?.name ?? id })}
            >
              {byId.get(id)?.name ?? tt("удалён")}
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}
          <button type="button" onClick={() => onChange([])} className="text-xs text-muted-foreground underline">
            {tt("снять все")}
          </button>
        </div>
      )}
      {options.length > 8 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt(searchPlaceholder)} className="pl-9" aria-label={tt(searchPlaceholder)} />
        </div>
      )}
      <div className="max-h-80 overflow-y-auto rounded-md border border-border">
        {[...groups.entries()].map(([group, items]) => {
          const all = items.every((i) => selected.has(i.id));
          return (
            <div key={group || "_"}>
              {group && (
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-surface/95 px-3 py-1.5 text-xs font-semibold">
                  {group}
                  <button type="button" onClick={() => setGroup(items, !all)} className="font-normal text-primary hover:underline">
                    {all ? tt("снять группу") : tt("выбрать все ({0})", { 0: items.length })}
                  </button>
                </div>
              )}
              {items.map((o) => (
                <label
                  key={o.id}
                  className={cn("flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm hover:bg-surface", selected.has(o.id) && "bg-primary/5")}
                >
                  <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggle(o.id)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]" />
                  <span className={cn(o.muted && "text-muted-foreground")}>
                    {o.name}
                    {o.hint && <span className="block text-xs text-muted-foreground">{o.hint}</span>}
                  </span>
                </label>
              ))}
            </div>
          );
        })}
        {visible.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">{tt("Ничего не найдено")}</p>}
      </div>
    </div>
  );
}
