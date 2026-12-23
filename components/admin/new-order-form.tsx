"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Minus, Phone, Plus, Search, Store, Trash2, UserCheck, X } from "lucide-react";
import Image from "@/components/ui/safe-image";
import { createStaffOrder, findCustomerByPhone, previewStaffOrder, type StaffPricing, type StaffPromoOption } from "@/lib/actions/staff-orders";
import { formatMoney } from "@/lib/format";
import { isValidMoldovanPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import type { ProductPickerOption } from "@/lib/admin-data";
import type { DeliveryCityView } from "@/lib/delivery";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { emptyAddress, type AddressValue } from "@/lib/address";
import { AddressFields } from "./address-fields";
import { Segmented } from "./analytics-controls";
import { useAdminT } from "@/components/admin/admin-i18n";

interface Line {
  key: string;
  productId: string;
  variantKey: string | null;
  isSlice: boolean;
  qty: number;
  label: string;
  /** Цена до акций — пока сервер не пересчитал */
  basePrice: number;
}

const money = (v: number) => formatMoney(v, "admin");
const lineKey = (productId: string, variantKey: string | null, isSlice: boolean) => `${productId}:${variantKey ?? ""}:${isSlice ? "s" : ""}`;

export function NewOrderForm({
  products,
  cities,
  promos = [],
  locations = [],
  defaultLocationId = "",
  zoneLocations = {},
}: {
  products: ProductPickerOption[];
  cities: DeliveryCityView[];
  /** Работающие заведения; поле «Заведение» видно, если их больше одного */
  locations?: { id: string; name: string }[];
  /** Заведение сотрудника */
  defaultLocationId?: string;
  /** Район доставки → заведение, которое его обслуживает */
  zoneLocations?: Record<string, string>;
  /** Скидки, которые этот сотрудник может выбрать вручную */
  promos?: StaffPromoOption[];
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [lines, setLines] = React.useState<Line[]>([]);
  const [promoIds, setPromoIds] = React.useState<string[]>([]);
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState<string>("all");
  const [choosing, setChoosing] = React.useState<ProductPickerOption | null>(null);
  const [pricing, setPricing] = React.useState<StaffPricing | null>(null);
  const [pricingBusy, setPricingBusy] = React.useState(false);

  const [source, setSource] = React.useState<"PHONE" | "IN_STORE">("PHONE");
  const [fulfillment, setFulfillment] = React.useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [phone, setPhone] = React.useState("");
  const [name, setName] = React.useState("");
  const [known, setKnown] = React.useState<{ orders: number } | null>(null);
  const [zoneId, setZoneId] = React.useState("");
  // Заведение: выбрано вручную → иначе заведение района доставки → иначе заведение сотрудника
  const [pickedLocation, setPickedLocation] = React.useState<string | null>(null);
  const chooseZone = (id: string) => {
    setZoneId(id);
    setPickedLocation(null);
  };
  const [address, setAddress] = React.useState<AddressValue>(emptyAddress());
  const [feeOverride, setFeeOverride] = React.useState("");
  const [payment, setPayment] = React.useState<"CASH" | "CARD_ON_DELIVERY">("CASH");
  const [comment, setComment] = React.useState("");
  const [ageChecked, setAgeChecked] = React.useState(false);
  const [confirm, setConfirm] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const groups = React.useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => map.set(p.categoryId, p.categoryName));
    return [...map.entries()];
  }, [products]);

  const visible = products.filter((p) => {
    if (group !== "all" && p.categoryId !== group) return false;
    const q = query.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q);
  });

  // Пересчёт цен и акций на сервере (с паузой, чтобы не дёргать на каждое нажатие)
  React.useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (lines.length === 0) {
        setPricing(null);
        return;
      }
      setPricingBusy(true);
      try {
        const result = await previewStaffOrder(
          lines.map((l) => ({ productId: l.productId, variantKey: l.variantKey, qty: l.qty, isSlice: l.isSlice })),
          promoIds,
          // Номер нужен для акций «один раз на номер»; неполный номер не отправляем
          isValidMoldovanPhone(phone) ? phone : null
        );
        if (!cancelled) setPricing(result);
      } finally {
        if (!cancelled) setPricingBusy(false);
      }
    }, lines.length ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lines, promoIds, phone]);

  // Постоянный клиент: имя и последний адрес по номеру телефона
  React.useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!isValidMoldovanPhone(phone)) {
        setKnown(null);
        return;
      }
      const customer = await findCustomerByPhone(phone);
      if (cancelled || !customer) return;
      setKnown({ orders: customer.orders });
      setName((prev) => prev || customer.name);
      if (customer.address) {
        setAddress((prev) => (prev.street || prev.house ? prev : { ...emptyAddress(), ...(customer.address as Partial<AddressValue>) }));
      }
      if (customer.zoneId) setZoneId((prev) => prev || customer.zoneId!);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phone]);

  const add = (product: ProductPickerOption, variantKey: string | null, isSlice: boolean) => {
    const key = lineKey(product.id, variantKey, isSlice);
    const variant = product.variants.find((v) => v.key === variantKey);
    setLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) return prev.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + 1) } : l));
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantKey,
          isSlice,
          qty: 1,
          label: isSlice ? `${product.name} — ${tt("кусок")}` : variant ? `${product.name} (${variant.name})` : product.name,
          basePrice: isSlice ? product.slice!.price : product.price + (variant?.priceDelta ?? 0),
        },
      ];
    });
  };

  const tap = (product: ProductPickerOption) => {
    if (product.variants.length > 0 || product.slice) setChoosing(product);
    else add(product, null, false);
  };

  const changeQty = (key: string, delta: number) =>
    setLines((prev) => prev.flatMap((l) => (l.key !== key ? [l] : l.qty + delta <= 0 ? [] : [{ ...l, qty: Math.min(50, l.qty + delta) }])));

  const zones = cities.flatMap((c) => c.zones.map((z) => ({ ...z, city: c.name })));
  const zone = zones.find((z) => z.id === zoneId);
  const autoLocation = source === "PHONE" && fulfillment === "DELIVERY" && zoneLocations[zoneId] ? zoneLocations[zoneId] : defaultLocationId;
  const locationId = pickedLocation ?? autoLocation;
  const itemsTotal = pricing?.total ?? lines.reduce((s, l) => s + l.basePrice * l.qty, 0);
  const tariffFee = zone ? (zone.freeFrom && itemsTotal >= zone.freeFrom ? 0 : zone.fee) : 0;
  const deliveryFee = fulfillment === "DELIVERY" ? (feeOverride !== "" ? Number(feeOverride) || 0 : tariffFee) : 0;
  const total = itemsTotal + deliveryFee;
  const hasSlices = lines.some((l) => l.isSlice);
  const count = lines.reduce((s, l) => s + l.qty, 0);

  const submit = async () => {
    if (lines.length === 0) {
      toast.error(tt("Добавьте товары"));
      return;
    }
    setPending(true);
    setErrors({});
    const result = await createStaffOrder({
      source,
      customerName: name,
      phone,
      fulfillment: source === "IN_STORE" ? "PICKUP" : fulfillment,
      zoneId,
      locationId: locations.length > 1 ? locationId : "",
      deliveryFee: fulfillment === "DELIVERY" && feeOverride !== "" ? Number(feeOverride) : null,
      ...address,
      comment,
      paymentMethod: payment,
      ageChecked,
      confirm,
      items: lines.map((l) => ({ productId: l.productId, variantKey: l.variantKey, qty: l.qty, isSlice: l.isSlice })),
      promoIds,
    });
    if (!result.ok) {
      setPending(false);
      setErrors(result.fieldErrors ?? {});
      toast.error(tt(result.error));
      // На телефоне форма ниже товаров: показываем первое поле с ошибкой и ставим в него курсор
      requestAnimationFrame(() => {
        const panel = document.getElementById("order-panel");
        const field = panel?.querySelector<HTMLElement>('[aria-invalid="true"]');
        (field ?? panel)?.scrollIntoView({ behavior: "smooth", block: "center" });
        field?.focus({ preventScroll: true });
      });
      return;
    }
    toast.success(tt(result.confirmed ? tt("Заказ оформлен и подтверждён") : tt("Заказ оформлен")));
    // Подтверждённый заказ печатается автоматически, если на устройстве включена автопечать
    router.push(`/admin/orders/${result.id}${result.confirmed ? "?print=auto" : ""}`);
  };

  return (
    <div className="grid gap-5 pb-28 lg:grid-cols-[1fr_400px] lg:items-start lg:pb-0">
      {/* ── Товары ── (min-w-0: строка групп прокручивается, а не растягивает колонку) */}
      <section className="min-w-0 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt("Поиск товара")} className="h-12 pl-10 text-base" aria-label={tt("Поиск товара")} />
          {query && (
            <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full hover:bg-surface" aria-label={tt("Очистить поиск")}>
              <X className="size-5" />
            </button>
          )}
        </div>
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {[["all", tt("Все")] as const, ...groups].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGroup(id)}
              className={cn(
                "h-10 shrink-0 rounded-full border-2 px-4 text-sm font-semibold",
                group === id ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {visible.map((product) => {
            const inOrder = lines.filter((l) => l.productId === product.id).reduce((s, l) => s + l.qty, 0);
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => tap(product)}
                  className={cn(
                    "relative flex h-full w-full flex-col overflow-hidden rounded-xl border-2 bg-card text-left transition-colors active:scale-[0.98]",
                    inOrder ? "border-primary" : "border-border hover:border-border-strong"
                  )}
                >
                  <span className="relative block aspect-[4/3] bg-muted">
                    {product.imageUrl && <Image src={product.imageUrl} alt="" fill sizes="(max-width: 640px) 50vw, 200px" className="object-cover" />}
                    {inOrder > 0 && (
                      <span className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                        {inOrder}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                    <span className="text-sm font-semibold leading-tight">{product.name}</span>
                    <span className="mt-auto text-sm text-muted-foreground">
                      {money(product.price)}
                      {product.slice && tt(" · кусок {0}", { 0: money(product.slice.price) })}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {!product.showOnSite && <span className="rounded bg-surface px-1.5 text-[11px] font-medium">{tt("в зале")}</span>}
                      {product.ageRestricted && <span className="rounded bg-charcoal px-1.5 text-[11px] font-medium text-cream">18+</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 && <li className="col-span-full py-6 text-center text-sm text-muted-foreground">{tt("Ничего не найдено")}</li>}
        </ul>
      </section>

      {/* ── Заказ ── */}
      <section id="order-panel" className="min-w-0 space-y-4 rounded-xl border-2 border-border-strong bg-card p-4 lg:sticky lg:top-4">
        <h2 className="text-lg font-semibold">{tt("Заказ")}{" "}{count > 0 && tt("· {0} шт.", { 0: count })}</h2>

        {lines.length === 0 ? (
          <p className="rounded-lg border-2 border-dashed border-border-strong p-4 text-center text-sm text-muted-foreground">{tt("Нажмите на товар слева, чтобы добавить")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center gap-2 px-2.5 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{line.label}</span>
                  <span className="block text-xs text-muted-foreground">{money(line.basePrice)} / {line.isSlice ? tt("кусок") : tt("шт.")}</span>
                </span>
                <div className="flex items-center rounded-lg border-2 border-border-strong bg-white">
                  <button type="button" onClick={() => changeQty(line.key, -1)} className="flex size-10 items-center justify-center hover:bg-muted" aria-label={tt("Меньше")}>
                    {line.qty === 1 ? <Trash2 className="size-4 text-destructive" /> : <Minus className="size-4" />}
                  </button>
                  <span className="w-8 text-center font-semibold tabular-nums">{line.qty}</span>
                  <button type="button" onClick={() => changeQty(line.key, 1)} className="flex size-10 items-center justify-center hover:bg-muted" aria-label={tt("Больше")}>
                    <Plus className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3">
          <Segmented
            label={tt("Источник заказа")}
            value={source}
            onChange={(v) => {
              setSource(v);
              if (v === "IN_STORE") setFulfillment("PICKUP");
            }}
            options={[
              { value: "PHONE", label: tt("📞 По телефону") },
              { value: "IN_STORE", label: tt("🏠 На месте") },
            ]}
          />
          {locations.length > 1 && (
            <label className="block space-y-1 text-sm font-medium">
              {tt("Заведение")}
              <NativeSelect id="field-locationId" value={locationId} onChange={(e) => setPickedLocation(e.target.value)} aria-invalid={!!errors.locationId}>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </NativeSelect>
              <span className="block text-xs font-normal text-muted-foreground">{tt("Со склада этого заведения спишутся ингредиенты")}</span>
              {errors.locationId && <span className="block text-xs text-destructive">{tt(errors.locationId)}</span>}
            </label>
          )}
          {source === "PHONE" && hasSlices && (
            <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{tt("Куски пиццы продаются только в зале — уберите их или выберите «На месте».")}</p>
          )}
          {source === "PHONE" && (
            <Segmented
              label={tt("Способ получения")}
              value={fulfillment}
              onChange={setFulfillment}
              options={[
                { value: "PICKUP", label: tt("Самовывоз") },
                { value: "DELIVERY", label: tt("Доставка") },
              ]}
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <label className="block space-y-1 text-sm font-medium">
            <span className={cn("flex items-end gap-1.5", CAPTION)}><Phone className="mb-0.5 size-4 shrink-0" /> <span>{tt("Телефон")}{" "}{source === "PHONE" || fulfillment === "DELIVERY" ? "*" : <OptionalMark tt={tt} />}</span></span>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="069 123 456" className="h-11" aria-invalid={!!errors.phone} />
            {errors.phone && <span className="block text-xs text-destructive">{tt(errors.phone)}</span>}
            {known && (
              <span className="flex items-center gap-1 text-xs text-success">
                <UserCheck className="size-3.5" /> {tt("Постоянный клиент · заказов:")}{" "}{known.orders}
              </span>
            )}
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span className={cn("flex items-end", CAPTION)}>
              <span>{tt("Имя")}{" "}{source === "PHONE" || fulfillment === "DELIVERY" ? "*" : <OptionalMark tt={tt} />}</span>
            </span>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" aria-invalid={!!errors.customerName} />
            {errors.customerName && <span className="block text-xs text-destructive">{tt(errors.customerName)}</span>}
          </label>
        </div>

        {source === "PHONE" && fulfillment === "DELIVERY" && (
          <div className="space-y-3 rounded-lg bg-surface/60 p-3">
            {zones.length > 0 && (
              <label className="block space-y-1 text-sm font-medium">
                {tt("Район *")}
                <NativeSelect value={zoneId} onChange={(e) => chooseZone(e.target.value)} aria-invalid={!!errors.zoneId}>
                  <option value="">{tt("— выберите район —")}</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {cities.length > 1 ? `${z.city}: ` : ""}
                      {z.name} — {z.fee > 0 ? money(z.fee) : tt("бесплатно")}
                    </option>
                  ))}
                </NativeSelect>
                {errors.zoneId && <span className="block text-xs text-destructive">{tt(errors.zoneId)}</span>}
              </label>
            )}
            <AddressFields value={address} onChange={setAddress} errors={errors} />
            <label className="block space-y-1 text-sm font-medium">
              {tt("Стоимость доставки, MDL")}
              <Input type="number" min={0} inputMode="decimal" value={feeOverride} onChange={(e) => setFeeOverride(e.target.value)} placeholder={zone ? tt("по тарифу: {0}", { 0: tariffFee }) : "0"} />
            </label>
          </div>
        )}

        <label className="block space-y-1 text-sm font-medium">
          {tt("Оплата")}
          <NativeSelect value={payment} onChange={(e) => setPayment(e.target.value as typeof payment)}>
            <option value="CASH">{tt("Наличными")}</option>
            <option value="CARD_ON_DELIVERY">{tt("Картой")}</option>
          </NativeSelect>
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {tt("Комментарий (для кухни / курьера)")}
          <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} />
        </label>

        {pricing?.requiresAgeCheck && (
          <label className={cn("flex items-start gap-3 rounded-lg border-2 p-3 text-sm", ageChecked ? "border-success bg-success/10" : "border-destructive bg-destructive/5")}>
            <Checkbox checked={ageChecked} onCheckedChange={(v) => setAgeChecked(v === true)} aria-invalid={!!errors.ageChecked && !ageChecked} />
            <span>
              <b>{tt("Возраст проверен (18+)")}</b>
              <span className="block text-xs text-muted-foreground">{tt("В заказе алкоголь")}</span>
            </span>
          </label>
        )}
        <label className="flex items-start gap-3 rounded-lg border-2 border-border-strong p-3 text-sm">
          <Checkbox checked={confirm} onCheckedChange={(v) => setConfirm(v === true)} />
          <span>
            <b>{tt("Сразу подтвердить")}</b>
            <span className="block text-xs text-muted-foreground">{tt("Снимите, чтобы заказ попал в «Ожидают подтверждения»")}</span>
          </span>
        </label>

        {promos.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-semibold">{tt("Скидка")}</p>
            <div className="flex flex-wrap gap-2">
              {promos.map((p) => {
                const on = promoIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPromoIds((ids) => (on ? ids.filter((id) => id !== p.id) : [...ids, p.id]))}
                    className={cn(
                      "rounded-lg border-2 px-3 py-2 text-left text-sm",
                      on ? "border-success bg-success/10" : "border-border-strong bg-card hover:border-primary"
                    )}
                  >
                    <span className="block font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">{p.description}</span>
                  </button>
                );
              })}
            </div>
            {promoIds.length > 0 && pricing && pricing.discountTotal === 0 && pricing.blockedNotes.length === 0 && (
              <p className="text-xs text-muted-foreground">{tt("Скидка не подходит к составу заказа (товары, группы или минимальная сумма).")}</p>
            )}
            {promoIds.length > 1 && (
              <p className="text-xs text-muted-foreground">{tt("Из нескольких скидок без «суммируется» применяется самая выгодная.")}</p>
            )}
          </div>
        )}

        {pricing && pricing.blockedNotes.length > 0 && (
          <p role="status" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm">
            {tt("Не применено:")}{" "}{pricing.blockedNotes.join("; ")}
          </p>
        )}
        <dl className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
          {pricing && pricing.discountTotal > 0 && (
            <>
              <div className="flex justify-between"><dt>{tt("Товары")}</dt><dd>{money(pricing.subtotal)}</dd></div>
              <div className="flex justify-between text-success"><dt>{tt("Скидка")}{" "}{pricing.promoNames.length > 0 && `(${pricing.promoNames.join(", ")})`}</dt><dd>−{money(pricing.discountTotal)}</dd></div>
            </>
          )}
          {fulfillment === "DELIVERY" && source === "PHONE" && <div className="flex justify-between"><dt>{tt("Доставка")}</dt><dd>{money(deliveryFee)}</dd></div>}
          <div className="flex items-center justify-between text-lg font-bold">
            <dt className="flex items-center gap-2">{tt("Итого")}{" "}{pricingBusy && <Loader2 className="size-4 animate-spin text-muted-foreground" />}</dt>
            <dd>{money(total)}</dd>
          </div>
        </dl>

        <Button size="lg" className="hidden w-full lg:flex" onClick={submit} disabled={pending || lines.length === 0}>
          {pending ? <Loader2 className="animate-spin" /> : <Check />} {tt("Оформить заказ")}
        </Button>
      </section>

      {/* Телефон/планшет: итог и кнопка всегда под рукой */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t-2 border-border-strong bg-card p-3 shadow-lg lg:hidden">
        <button type="button" onClick={() => document.getElementById("order-panel")?.scrollIntoView({ behavior: "smooth" })} className="min-w-0 flex-1 text-left">
          <span className="block text-xs text-muted-foreground">{count} {tt("шт. · к заказу ↓")}</span>
          <span className="block text-lg font-bold">{money(total)}</span>
        </button>
        <Button size="lg" onClick={submit} disabled={pending || lines.length === 0}>
          {pending ? <Loader2 className="animate-spin" /> : <Check />} {tt("Оформить")}
        </Button>
      </div>

      {/* Выбор варианта или кусков */}
      <Dialog open={choosing !== null} onOpenChange={(open) => !open && setChoosing(null)}>
        <DialogContent className="max-w-md">
          {choosing && (
            <>
              <DialogHeader>
                <DialogTitle>{choosing.name}</DialogTitle>
              </DialogHeader>
              <div className="grid gap-2">
                {choosing.variants.length > 0
                  ? choosing.variants.map((v) => (
                      <Button key={v.key} variant="outline" size="lg" className="justify-between" onClick={() => { add(choosing, v.key, false); setChoosing(null); }}>
                        <span>{v.name}</span>
                        <span>{money(choosing.price + v.priceDelta)}</span>
                      </Button>
                    ))
                  : (
                    <Button variant="outline" size="lg" className="justify-between" onClick={() => { add(choosing, null, false); setChoosing(null); }}>
                      <span>{tt("Целиком")}</span>
                      <span>{money(choosing.price)}</span>
                    </Button>
                  )}
                {choosing.slice && (
                  <Button
                    variant="outline"
                    size="lg"
                    className="justify-between"
                    onClick={() => {
                      add(choosing, null, true);
                      setChoosing(null);
                      // Куски продаются только в зале — источник переключаем сами, без лишнего шага
                      if (source !== "IN_STORE") {
                        setSource("IN_STORE");
                        setFulfillment("PICKUP");
                        toast.info(tt("Куски — только в зале: источник переключён на «На месте»"));
                      }
                    }}
                  >
                    <span className="flex items-center gap-2"><Store className="size-4" /> {tt("Кусок (1/")}{choosing.slice.count})</span>
                    <span>{money(choosing.slice.price)}</span>
                  </Button>
                )}
                {choosing.slice && source !== "IN_STORE" && (
                  <p className="text-xs text-muted-foreground">{tt("Кусок продаётся только в зале — заказ переключится на «На месте».")}</p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Подписи «Телефон» и «Имя» стоят рядом (две колонки): одинаковая высота
 * подписи, чтобы поля ввода были на одной линии, даже если одна подпись
 * перенеслась на вторую строку. В одну колонку (lg) — без запаса.
 */
const CAPTION = "sm:min-h-10 lg:min-h-0 xl:min-h-10";

function OptionalMark({ tt }: { tt: (text: string) => string }) {
  return <span className="text-xs font-normal text-muted-foreground">{tt("(необязательно)")}</span>;
}
