"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Star, Trash2 } from "lucide-react";
import { deleteWarehouse, saveWarehouse, setDefaultWarehouse, setLocationWarehouse } from "@/lib/actions/warehouses";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface WarehouseRow {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  locations: number;
  items: number;
}

export interface LocationRow {
  id: string;
  name: string;
  isActive: boolean;
  warehouseId: string | null;
}

/** Склады и какие заведения с какого склада берут ингредиенты */
export function WarehousesManager({ warehouses, locations, canEdit }: { warehouses: WarehouseRow[]; locations: LocationRow[]; canEdit: boolean }) {
  const tt = useAdminT();
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [names, setNames] = React.useState<Record<string, string>>(Object.fromEntries(warehouses.map((w) => [w.id, w.name])));
  React.useEffect(() => {
    queueMicrotask(() => setNames(Object.fromEntries(warehouses.map((w) => [w.id, w.name]))));
  }, [warehouses]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
    const result = await fn();
    if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
    else toast.success(tt(success));
    router.refresh();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="wh-list">
        <div>
          <h2 id="wh-list" className="font-semibold">{tt("Склады")}</h2>
          <p className="text-xs text-muted-foreground">
            {tt("У каждого склада свои остатки, минимумы, журнал и заявки; список позиций и рецепты — общие. Основной склад — для заказов без заведения и заведений без склада.")}
          </p>
        </div>
        <ul className="divide-y divide-border rounded-md border border-border">
          {warehouses.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <Input
                value={names[w.id] ?? ""}
                onChange={(e) => setNames({ ...names, [w.id]: e.target.value })}
                onBlur={() => names[w.id] !== w.name && run(() => saveWarehouse(w.id, { name: names[w.id] }), "Склад переименован")}
                className="h-9 min-w-40 flex-1"
                aria-label={tt("Название склада")}
                disabled={!canEdit}
              />
              {w.isDefault ? (
                <Badge variant="success" className="gap-1">
                  <Star className="size-3" /> {tt("основной")}
                </Badge>
              ) : (
                canEdit &&
                w.isActive && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => run(() => setDefaultWarehouse(w.id), "Основной склад изменён")}>
                    <Star /> {tt("Сделать основным")}
                  </Button>
                )
              )}
              <span className="text-xs text-muted-foreground">{tt("заведений: {0}", { 0: w.locations })}</span>
              <label className="flex items-center gap-1.5 text-xs">
                <Switch
                  checked={w.isActive}
                  disabled={!canEdit || w.isDefault}
                  onCheckedChange={(isActive) => run(() => saveWarehouse(w.id, { name: w.name, isActive }), isActive ? "Склад включён" : "Склад выключен")}
                  aria-label={tt("{0}: работает", { 0: w.name })}
                />
                {tt("работает")}
              </label>
              {canEdit && !w.isDefault && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={tt("Удалить склад")}
                  onClick={async () => {
                    if (!(await askConfirm(tt("Удалить склад «{0}»?", { 0: w.name })))) return;
                    await run(() => deleteWarehouse(w.id), "Склад удалён");
                  }}
                >
                  <Trash2 className="text-destructive" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const result = await saveWarehouse(null, { name });
              if (!result.ok) {
                toast.error(tt(result.error ?? "Ошибка"));
                return;
              }
              toast.success(tt("Склад добавлен"));
              setName("");
              router.refresh();
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("Например: Склад Ботаника")} aria-label={tt("Новый склад")} />
            <Button type="submit" disabled={name.trim().length < 2}>
              <Plus /> {tt("Добавить склад")}
            </Button>
          </form>
        )}
        <p className="text-xs text-muted-foreground">
          {tt("Новый склад пустой: внесите остатки инвентаризацией («Факт») или переместите позиции с другого склада. Удалить можно только склад без истории — иначе выключите его.")}
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="wh-locations">
        <div>
          <h2 id="wh-locations" className="font-semibold">{tt("Заведения и их склады")}</h2>
          <p className="text-xs text-muted-foreground">
            {tt("Заказ списывает ингредиенты со склада своего заведения. Две пиццерии могут брать с одного склада — выберите для обеих один и тот же. Заведения добавляются в разделе «Заведения».")}
          </p>
        </div>
        {locations.length === 0 ? (
          <p className="rounded-md bg-muted/60 p-3 text-sm text-muted-foreground">{tt("Заведений пока нет — все заказы списываются с основного склада.")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {locations.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-sm font-medium">
                  {l.name}
                  {!l.isActive && <Badge variant="outline" className="ml-2">{tt("скрыто")}</Badge>}
                </span>
                <NativeSelect
                  className="w-56"
                  value={l.warehouseId ?? ""}
                  disabled={!canEdit}
                  aria-label={tt("{0}: склад", { 0: l.name })}
                  onChange={(e) => e.target.value && run(() => setLocationWarehouse(l.id, e.target.value), "Склад заведения изменён")}
                >
                  {!l.warehouseId && <option value="">{tt("— основной склад —")}</option>}
                  {warehouses
                    .filter((w) => w.isActive || w.id === l.warehouseId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </NativeSelect>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
