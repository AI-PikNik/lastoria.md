"use client";

import * as React from "react";
import { PROMO_TERM_LABELS, promoRunning, promoTermChanges } from "@/lib/promo-changes";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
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
import { ImageUploadField } from "./image-upload-field";
import { PromoTargetPicker, type PickerOption } from "./promo-target-picker";
import { useAdminT } from "@/components/admin/admin-i18n";

interface Option {
  id: string;
  name: string;
}

interface ProductOption extends Option {
  categoryId?: string;
  isActive?: boolean;
}

interface CategoryOption extends Option {
  kind?: string;
  isActive?: boolean;
}

/** Что делает каждый тип — чтобы «3 пиццы за 350» не настроили как скидку 350 MDL */
const TYPE_HINTS: Record<string, string> = {
  PERCENT: "Скидка в процентах на выбранные товары (или весь заказ).",
  FIXED: "Скидка на сумму: столько MDL вычитается из выбранных товаров. Это НЕ цена набора — для «3 пиццы за 350» выберите «Комплект».",
  PRODUCT_OVERRIDE: "Новая цена за штуку каждого выбранного товара.",
  BUNDLE: "Набор товаров за одну цену: скидка действует, только когда в корзине собран весь комплект. Пример: «Маргарита + Дьявола + Веганская за 350 MDL» или «любые 3 пиццы за 350 MDL».",
};

const SCOPE_HINTS: Record<string, string> = {
  PRODUCT: "Отметьте конкретные товары. Поиск — по названию; «выбрать все» у группы отмечает всё из неё сразу.",
  CATEGORY: "Группы — как разделы меню на сайте (Пицца, Напитки…). Скидка на все товары выбранных групп, в том числе добавленные позже.",
  PRODUCT_TYPE:
    "Тип задаётся у каждой группы (Группы товаров → «Тип»). Удобно, когда групп одного типа несколько: например, «Пицца классика» и «Пицца премиум» — обе типа «Пицца». Если группа одна — проще выбрать её в «Группы товаров».",
  CART: "Скидка на весь заказ (с учётом минимальной суммы, если задана).",
};

interface PromoData {
  id: string;
  name: string;
  publicNames: unknown;
  code: string | null;
  type: string;
  value: number;
  scope: string;
  targetIds: string[];
  /** Комплект: штук в комплекте (null — все выбранные товары по 1 шт) */
  bundleQty?: number | null;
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
  showOnSite: boolean;
  descriptions: unknown;
  imageUrl: string | null;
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
  products: ProductOption[];
  categories: CategoryOption[];
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [type, setType] = React.useState(promo?.type ?? "PERCENT");
  const [scope, setScope] = React.useState(promo?.scope ?? "PRODUCT");
  const [targetIds, setTargetIds] = React.useState<string[]>(promo?.targetIds ?? []);
  // Комплект: «все выбранные товары по 1 шт» или «любые N штук из выбранных»
  const [bundleMode, setBundleMode] = React.useState<"all" | "any">(promo?.bundleQty ? "any" : "all");
  const [bundleQty, setBundleQty] = React.useState(promo?.bundleQty ? String(promo.bundleQty) : "3");
  const bundleAll = bundleMode === "all" && scope === "PRODUCT";
  const [publicNames, setPublicNames] = React.useState(toLocalized(promo?.publicNames));
  const [descriptions, setDescriptions] = React.useState(toLocalized(promo?.descriptions));
  const [imageUrl, setImageUrl] = React.useState<string | null>(promo?.imageUrl ?? null);
  const [showOnSite, setShowOnSite] = React.useState(promo?.showOnSite ?? false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("type", type);
    formData.set("scope", scope);
    formData.set("publicNames", JSON.stringify(publicNames));
    formData.set("descriptions", JSON.stringify(descriptions));
    formData.set("imageUrl", imageUrl ?? "");
    if (showOnSite) formData.set("showOnSite", "on");
    else formData.delete("showOnSite");
    formData.set("targetIds", JSON.stringify(scope === "CART" ? [] : targetIds));
    formData.set("bundleMode", bundleAll ? "all" : "any");
    formData.set("bundleQty", bundleQty);

    // Действующая акция: ключевые условия меняются только после подтверждения
    if (promo && promoRunning(promo)) {
      const num = (key: string) => {
        const raw = String(formData.get(key) ?? "").trim();
        return raw === "" ? null : Number(raw);
      };
      const changes = promoTermChanges(
        {
          code: promo.code ?? "",
          type: promo.type,
          value: promo.value,
          scope: promo.scope,
          targetIds: promo.scope === "CART" ? [] : promo.targetIds,
          bundleQty: promo.type === "BUNDLE" ? (promo.bundleQty ?? null) : null,
          minOrderAmount: promo.minOrderAmount,
          startsAt: promo.startsAt,
          endsAt: promo.endsAt,
          isActive: promo.isActive,
          maxUses: promo.maxUses,
          onePerPhone: promo.onePerPhone,
          linkOnly: promo.linkOnly,
          channel: promo.channel,
        },
        {
          code: String(formData.get("code") ?? ""),
          type,
          value: num("value") ?? 0,
          scope,
          targetIds: scope === "CART" ? [] : targetIds,
          bundleQty: type === "BUNDLE" && !bundleAll ? Number(bundleQty) || null : null,
          minOrderAmount: num("minOrderAmount"),
          startsAt: String(formData.get("startsAt") ?? ""),
          endsAt: String(formData.get("endsAt") ?? ""),
          isActive: formData.get("isActive") === "on",
          maxUses: num("maxUses"),
          onePerPhone: formData.get("onePerPhone") === "on",
          linkOnly: formData.get("linkOnly") === "on",
          channel: String(formData.get("channel") ?? promo.channel),
        }
      );
      if (
        changes.length > 0 &&
        !(await askConfirm(
          tt("Акция сейчас действует. Меняются: {0}. Покупатели увидят новые условия сразу; уже оформленные заказы не изменятся. Сохранить?", {
            0: changes.map((key) => tt(PROMO_TERM_LABELS[key])).join(", "),
          }),
          tt("Да, сохранить")
        ))
      ) {
        setPending(false);
        return;
      }
    }

    const result = promo
      ? await updatePromo(promo.id, formData)
      : await createPromo(formData);

    setPending(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      setFormError(tt(result.error ?? null));
      toast.error(tt(result.error ?? "Проверьте форму"));
      return;
    }

    toast.success(tt(promo ? "Промо обновлено" : "Промо создано"));
    router.push("/admin/promos?show=all");
    router.refresh();
  };

  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const targetOptions: PickerOption[] =
    scope === "PRODUCT"
      ? products.map((p) => ({
          id: p.id,
          name: p.name,
          group: (p.categoryId && categoryName.get(p.categoryId)) || tt("Без группы"),
          hint: p.isActive === false ? tt("скрыт") : undefined,
          muted: p.isActive === false,
        }))
      : scope === "CATEGORY"
      ? categories.map((c) => ({ id: c.id, name: c.name, hint: c.isActive === false ? tt("скрыта") : undefined, muted: c.isActive === false }))
      : scope === "PRODUCT_TYPE"
      ? Object.entries(CATEGORY_KIND_LABELS).map(([id, name]) => {
          // Какие группы сейчас относятся к этому типу — чтобы было понятно, что попадёт в акцию
          const members = categories.filter((c) => c.kind === id).map((c) => c.name);
          return { id, name: tt(name), hint: members.length ? tt("группы: {0}", { 0: members.join(", ") }) : tt("групп этого типа нет"), muted: members.length === 0 };
        })
      : [];

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <div className="space-y-4 rounded-xl border border-border bg-card p-6">
        <div>
          <Label htmlFor="name">{tt("Внутреннее название (видно только в админке)")}</Label>
          <Input id="name" name="name" defaultValue={promo?.name} required />
          {errors.name && <p className="mt-1 text-xs text-destructive">{tt(errors.name)}</p>}
        </div>
        <LocalizedFields
          id="publicNames"
          label={tt("Название для покупателей (в корзине)")}
          hint={tt("Пустые языки заменяются румынским названием, а если и его нет — внутренним.")}
          value={publicNames}
          onChange={setPublicNames}
          maxLength={200}
        />
        <div>
          <Label htmlFor="code">{tt("Промокод (необязательно)")}</Label>
          <Input id="code" name="code" defaultValue={promo?.code ?? ""} placeholder="LETO2026" className="uppercase" />
          <p className="mt-1 text-xs text-muted-foreground">{tt("Если указан — скидка действует только после ввода кода в корзине. Пусто — применяется автоматически.")}</p>
          {errors.code && <p className="mt-1 text-xs text-destructive">{tt(errors.code)}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>{tt("Тип скидки")}</Label>
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v);
                // Комплект — из конкретных товаров или групп, не «весь заказ»
                if (v === "BUNDLE" && scope === "CART") setScope("PRODUCT");
              }}
            >
              <SelectTrigger aria-label={tt("Тип скидки")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PERCENT">{tt("Процент")}</SelectItem>
                <SelectItem value="FIXED">{tt("Фиксированная сумма")}</SelectItem>
                <SelectItem value="PRODUCT_OVERRIDE">{tt("Спец. цена товара")}</SelectItem>
                <SelectItem value="BUNDLE">{tt("Комплект за фиксированную цену")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="value">
              {type === "PERCENT" ? tt("Значение, %") : type === "BUNDLE" ? tt("Цена комплекта, MDL") : tt("Значение, MDL")}
            </Label>
            <Input id="value" name="value" type="number" step="0.01" defaultValue={promo?.value} required />
            {errors.value && <p className="mt-1 text-xs text-destructive">{tt(errors.value)}</p>}
          </div>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{tt(TYPE_HINTS[type] ?? "")}</p>

        <div>
          <Label>{tt("Область действия")}</Label>
          <Select value={scope} onValueChange={(v) => { setScope(v); setTargetIds([]); }}>
            <SelectTrigger aria-label={tt("Область действия")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="PRODUCT">{tt("Отдельные товары")}</SelectItem>
              <SelectItem value="CATEGORY">{tt("Группы товаров (разделы меню)")}</SelectItem>
              <SelectItem value="PRODUCT_TYPE">{tt("Все группы одного типа")}</SelectItem>
              {type !== "BUNDLE" && <SelectItem value="CART">{tt("Весь заказ")}</SelectItem>}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{tt(SCOPE_HINTS[scope])}</p>
        </div>

        {scope !== "CART" && (
          <div>
            <Label>{scope === "PRODUCT" ? tt("Товары") : scope === "CATEGORY" ? tt("Группы") : tt("Типы групп")}</Label>
            <div className="mt-2">
              <PromoTargetPicker
                options={targetOptions}
                value={targetIds}
                onChange={setTargetIds}
                searchPlaceholder={scope === "PRODUCT" ? tt("Найти товар или группу") : tt("Найти")}
              />
            </div>
            {errors.targetIds && <p className="mt-1 text-xs text-destructive">{tt(errors.targetIds)}</p>}
          </div>
        )}

        {type === "BUNDLE" && scope !== "CART" && (
          <fieldset className="space-y-2 rounded-lg border-2 border-border-strong p-3 text-sm">
            <legend className="px-1 font-medium">{tt("Состав комплекта")}</legend>
            {scope === "PRODUCT" && (
              <label className="flex items-start gap-2">
                <input type="radio" name="bundleModeRadio" checked={bundleMode === "all"} onChange={() => setBundleMode("all")} className="mt-1 size-4 accent-[var(--color-primary)]" />
                <span>
                  {tt("Все выбранные товары — по 1 шт.")}
                  <span className="block text-xs text-muted-foreground">{tt("Скидка — только когда в корзине есть каждый выбранный товар. Пример: Маргарита + Дьявола + Веганская.")}</span>
                </span>
              </label>
            )}
            <label className="flex items-start gap-2">
              <input type="radio" name="bundleModeRadio" checked={!bundleAll} onChange={() => setBundleMode("any")} className="mt-1 size-4 accent-[var(--color-primary)]" />
              <span className="flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  {tt("Любые")}
                  <Input
                    aria-label={tt("Сколько штук в комплекте")}
                    type="number"
                    min={2}
                    max={50}
                    value={bundleQty}
                    onChange={(e) => {
                      setBundleQty(e.target.value);
                      setBundleMode("any");
                    }}
                    className="h-9 w-20"
                  />
                  {tt("шт. из выбранных")}
                </span>
                <span className="block text-xs text-muted-foreground">{tt("Например, любые 3 пиццы из группы «Пицца». В комплект идут самые дорогие из подходящих штук.")}</span>
              </span>
            </label>
            {errors.bundleQty && <p className="text-xs text-destructive">{tt(errors.bundleQty)}</p>}
            <p className="text-xs text-muted-foreground">
              {tt("Скидка = сумма товаров комплекта − цена комплекта. Если в корзине два полных комплекта — скидка на оба; лишние штуки — по обычной цене. Комплект дешевле цены акции — скидки нет.")}
            </p>
          </fieldset>
        )}

        <div>
          <Label htmlFor="minOrderAmount">{tt("Минимальная сумма заказа (необязательно)")}</Label>
          <Input id="minOrderAmount" name="minOrderAmount" type="number" step="0.01" defaultValue={promo?.minOrderAmount ?? ""} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimeField name="startsAt" label={tt("Начало действия")} defaultValue={promo?.startsAt} presets="start" error={errors.startsAt} />
          <DateTimeField name="endsAt" label={tt("Окончание действия")} defaultValue={promo?.endsAt} presets="end" error={errors.endsAt} />
        </div>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">{tt("Ограничение участников")}</legend>
          <div>
            <Label htmlFor="maxUses">{tt("Лимит заказов с этой акцией (необязательно)")}</Label>
            <Input id="maxUses" name="maxUses" type="number" min={1} step={1} inputMode="numeric" defaultValue={promo?.maxUses ?? ""} placeholder={tt("Без лимита")} />
            {errors.maxUses && <p className="mt-1 text-xs text-destructive">{tt(errors.maxUses)}</p>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="onePerPhone" className="font-normal">{tt("Один заказ на номер телефона")}</Label>
            <Switch id="onePerPhone" name="onePerPhone" defaultChecked={promo?.onePerPhone ?? false} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="linkOnly" className="font-normal">
              {tt("Только по рекламной ссылке")}
              <span className="block text-xs text-muted-foreground">
                {tt("Код вручную не действует; один переход по ссылке — одна покупка. Пересланная после заказа ссылка скидку не даёт.")}
              </span>
            </Label>
            <Switch id="linkOnly" name="linkOnly" defaultChecked={promo?.linkOnly ?? false} />
          </div>
          <p className="text-xs text-muted-foreground">
            {tt("Лимит 100 + «один на номер» = скидку получат первые 100 человек. Отменённые заказы место освобождают. Когда лимит исчерпан, акция перестаёт применяться — даже если ссылку или промокод получит 101-й человек.")}
          </p>
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">{tt("Раздел «Акции» на сайте")}</legend>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="showOnSite" className="font-normal">
              {tt("Показывать на сайте")}
              <span className="block text-xs text-muted-foreground">
                {tt("Карточка акции появится в разделе «Акции» (пункт меню сайта). Выключено — акция скрыта, но скидка продолжает работать: автоматически, по промокоду или по ссылке.")}
              </span>
            </Label>
            <Switch id="showOnSite" checked={showOnSite} onCheckedChange={setShowOnSite} />
          </div>
          {errors.showOnSite && <p className="text-xs text-destructive">{tt(errors.showOnSite)}</p>}
          <LocalizedFields
            id="descriptions"
            label={tt("Описание акции для покупателей")}
            hint={tt("Условия простыми словами: что входит, до какого числа, как получить. Пустые языки заменяются румынским.")}
            value={descriptions}
            onChange={setDescriptions}
            multiline
            rows={4}
            maxLength={1000}
          />
          <ImageUploadField value={imageUrl} onChange={setImageUrl} folder="promos" label={tt("Картинка акции (необязательно, горизонтальная 16:9)")} />
          <p className="text-xs text-muted-foreground">
            {tt("Пока акция действует, она в «Действующих акциях»; когда истечёт срок, закончатся места или вы её выключите — переходит в «Завершённые» (на сайте видны последние 12). Убрать карточку совсем — выключите «Показывать на сайте». Акции «только по ссылке» и «только админка» в разделе не показываются.")}
          </p>
        </fieldset>

        <div className="flex items-center justify-between">
          <Label htmlFor="isActive" className="font-normal">{tt("Активно")}</Label>
          <Switch id="isActive" name="isActive" defaultChecked={promo?.isActive ?? true} />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="stackable" className="font-normal">
            {tt("Суммируется с другими промо")}
          </Label>
          <Switch id="stackable" name="stackable" defaultChecked={promo?.stackable ?? false} />
        </div>

        <fieldset className="space-y-3 rounded-lg border-2 border-border-strong p-3">
          <legend className="px-1 text-sm font-semibold">{tt("Где действует")}</legend>
          <select
            name="channel"
            defaultValue={promo?.channel ?? "ALL"}
            className="h-11 w-full rounded-md border border-input bg-card px-3 text-base sm:text-sm"
          >
            <option value="ALL">{tt("Сайт и заказы из админки")}</option>
            <option value="SITE">{tt("Только сайт")}</option>
            <option value="STAFF">{tt("Только админка — сотрудник выбирает в «Новом заказе»")}</option>
          </select>
          <p className="text-xs text-muted-foreground">
            {tt("«Сайт и админка» без промокода применяется сама везде. С промокодом — на сайте по коду, в админке сотрудник выбирает её вручную. «Только админка» на сайте не действует и не применяется сама: сотрудник отмечает её в «Новом заказе».")}
          </p>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{tt("Кто может выбрать в «Новом заказе»")}</p>
            {STAFF_ROLE_OPTIONS.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="staffRoles"
                  value={value}
                  defaultChecked={(promo?.staffRoles ?? ["ADMIN", "HALL_MANAGER", "MANAGER"]).includes(value)}
                  className="size-4 accent-[var(--color-primary)]"
                />
                {tt(label)}
              </label>
            ))}
            {errors.staffRoles && <p className="text-xs text-destructive">{tt(errors.staffRoles)}</p>}
          </div>
        </fieldset>

        {formError && <p className="text-sm text-destructive">{tt(formError)}</p>}
      </div>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? tt("Сохранение…") : promo ? tt("Сохранить изменения") : tt("Создать промо")}
      </Button>
    </form>
  );
}
