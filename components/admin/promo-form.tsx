"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createPromo, updatePromo } from "@/lib/actions/promos";
import { CATEGORY_KIND_LABELS } from "@/lib/constants";
import { LocalizedFields } from "./localized-fields";
import { toLocalized } from "@/lib/admin-forms";
import { DateTimeField } from "./date-time-field";

interface Option {
  id: string;
  name: string;
}

interface PromoData {
  id: string;
  name: string;
  publicNames: unknown;
  code: string | null;
  type: string;
  value: number;
  scope: string;
  targetIds: string[];
  minOrderAmount: number | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  stackable: boolean;
  channel: string;
  staffRoles: string[];
  maxUses: number | null;
  onePerPhone: boolean;
  linkOnly: boolean;
}

const STAFF_ROLE_OPTIONS = [
  ["ADMIN", "Администратор"],
  ["HALL_MANAGER", "Менеджер зала"],
  ["MANAGER", "Оператор"],
] as const;

export function PromoForm({
  promo,
  products,
  categories,
}: {
  promo?: PromoData;
  products: Option[];
  categories: Option[];
}) {
  const router = useRouter();
  const [type, setType] = React.useState(promo?.type ?? "PERCENT");
  const [scope, setScope] = React.useState(promo?.scope ?? "PRODUCT");
  const [targetIds, setTargetIds] = React.useState<string[]>(promo?.targetIds ?? []);
  const [publicNames, setPublicNames] = React.useState(toLocalized(promo?.publicNames));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const toggleTarget = (id: string) => {
    setTargetIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("type", type);
    formData.set("scope", scope);
    formData.set("publicNames", JSON.stringify(publicNames));
    formData.set("targetIds", JSON.stringify(scope === "CART" ? [] : targetIds));

    const result = promo
      ? await updatePromo(promo.id, formData)
      : await createPromo(formData);

    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error ?? null);
      toast.error(result.error ?? "Проверьте форму");
      return;
    }

    toast.success(promo ? "Промо обновлено" : "Промо создано");
    router.push("/admin/promos");
    router.refresh();
  };

  const targetOptions: Option[] =
    scope === "PRODUCT"
      ? products
      : scope === "CATEGORY"
      ? categories
      : scope === "PRODUCT_TYPE"
      ? Object.entries(CATEGORY_KIND_LABELS).map(([id, name]) => ({ id, name }))
      : [];

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <div className="space-y-4 rounded-xl border border-border bg-card p-6">
        <div>
          <Label htmlFor="name">Внутреннее название (видно только в админке)</Label>
          <Input id="name" name="name" defaultValue={promo?.name} required />
          {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name}</p>}
        </div>
        <LocalizedFields
          id="publicNames"
          label="Название для покупателей (в корзине)"
          hint="Пустые языки заменяются румынским названием, а если и его нет — внутренним."
          value={publicNames}
          onChange={setPublicNames}
          maxLength={200}
        />
        <div>
          <Label htmlFor="code">Промокод (необязательно)</Label>
          <Input id="code" name="code" defaultValue={promo?.code ?? ""} placeholder="LETO2026" className="uppercase" />
          <p className="mt-1 text-xs text-muted-foreground">Если указан — скидка действует только после ввода кода в корзине. Пусто — применяется автоматически.</p>
          {errors.code && <p className="mt-1 text-xs text-destructive">{errors.code}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Тип скидки</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PERCENT">Процент</SelectItem>
                <SelectItem value="FIXED">Фиксированная сумма</SelectItem>
                <SelectItem value="PRODUCT_OVERRIDE">Спец. цена товара</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="value">
              {type === "PERCENT" ? "Значение, %" : "Значение, MDL"}
            </Label>
            <Input id="value" name="value" type="number" step="0.01" defaultValue={promo?.value} required />
            {errors.value && <p className="mt-1 text-xs text-destructive">{errors.value}</p>}
          </div>
        </div>

        <div>
          <Label>Область действия</Label>
          <Select value={scope} onValueChange={(v) => { setScope(v); setTargetIds([]); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="PRODUCT">Товар</SelectItem>
              <SelectItem value="CATEGORY">Группа товаров</SelectItem>
              <SelectItem value="PRODUCT_TYPE">Тип группы (пицца, напитки…)</SelectItem>
              <SelectItem value="CART">Вся корзина</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {scope !== "CART" && (
          <div>
            <Label>Цели</Label>
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-3">
              {targetOptions.map((option) => (
                <div key={option.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`target-${option.id}`}
                    checked={targetIds.includes(option.id)}
                    onCheckedChange={() => toggleTarget(option.id)}
                  />
                  <Label htmlFor={`target-${option.id}`} className="font-normal">
                    {option.name}
                  </Label>
                </div>
              ))}
            </div>
            {errors.targetIds && <p className="mt-1 text-xs text-destructive">{errors.targetIds}</p>}
          </div>
        )}

        <div>
          <Label htmlFor="minOrderAmount">Минимальная сумма заказа (необязательно)</Label>
          <Input id="minOrderAmount" name="minOrderAmount" type="number" step="0.01" defaultValue={promo?.minOrderAmount ?? ""} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimeField name="startsAt" label="Начало действия" defaultValue={promo?.startsAt} presets="start" error={errors.startsAt} />
          <DateTimeField name="endsAt" label="Окончание действия" defaultValue={promo?.endsAt} presets="end" error={errors.endsAt} />
        </div>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">Ограничение участников</legend>
          <div>
            <Label htmlFor="maxUses">Лимит заказов с этой акцией (необязательно)</Label>
            <Input id="maxUses" name="maxUses" type="number" min={1} step={1} inputMode="numeric" defaultValue={promo?.maxUses ?? ""} placeholder="Без лимита" />
            {errors.maxUses && <p className="mt-1 text-xs text-destructive">{errors.maxUses}</p>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="onePerPhone" className="font-normal">Один заказ на номер телефона</Label>
            <Switch id="onePerPhone" name="onePerPhone" defaultChecked={promo?.onePerPhone ?? false} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="linkOnly" className="font-normal">
              Только по рекламной ссылке
              <span className="block text-xs text-muted-foreground">
                Код вручную не действует; один переход по ссылке — одна покупка. Пересланная после заказа ссылка скидку не даёт.
              </span>
            </Label>
            <Switch id="linkOnly" name="linkOnly" defaultChecked={promo?.linkOnly ?? false} />
          </div>
          <p className="text-xs text-muted-foreground">
            Лимит 100 + «один на номер» = скидку получат первые 100 человек. Отменённые заказы место освобождают.
            Когда лимит исчерпан, акция перестаёт применяться — даже если ссылку или промокод получит 101-й человек.
          </p>
        </fieldset>

        <div className="flex items-center justify-between">
          <Label htmlFor="isActive" className="font-normal">Активно</Label>
          <Switch id="isActive" name="isActive" defaultChecked={promo?.isActive ?? true} />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="stackable" className="font-normal">
            Суммируется с другими промо
          </Label>
          <Switch id="stackable" name="stackable" defaultChecked={promo?.stackable ?? false} />
        </div>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">Где действует</legend>
          <select
            name="channel"
            defaultValue={promo?.channel ?? "ALL"}
            className="h-11 w-full rounded-md border border-input bg-card px-3 text-base sm:text-sm"
          >
            <option value="ALL">Сайт и заказы из админки</option>
            <option value="SITE">Только сайт</option>
            <option value="STAFF">Только админка — сотрудник выбирает в «Новом заказе»</option>
          </select>
          <p className="text-xs text-muted-foreground">
            «Сайт и админка» без промокода применяется сама везде. С промокодом — на сайте по коду, в админке
            сотрудник выбирает её вручную. «Только админка» на сайте не действует и не применяется сама: сотрудник
            отмечает её в «Новом заказе».
          </p>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Кто может выбрать в «Новом заказе»</p>
            {STAFF_ROLE_OPTIONS.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="staffRoles"
                  value={value}
                  defaultChecked={(promo?.staffRoles ?? ["ADMIN", "HALL_MANAGER", "MANAGER"]).includes(value)}
                  className="size-4 accent-[var(--color-primary)]"
                />
                {label}
              </label>
            ))}
            {errors.staffRoles && <p className="text-xs text-destructive">{errors.staffRoles}</p>}
          </div>
        </fieldset>

        {formError && <p className="text-sm text-destructive">{formError}</p>}
      </div>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Сохранение…" : promo ? "Сохранить изменения" : "Создать промо"}
      </Button>
    </form>
  );
}
