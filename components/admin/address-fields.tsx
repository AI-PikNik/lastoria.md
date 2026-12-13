"use client";

import { Input } from "@/components/ui/input";
import type { AddressField, AddressValue } from "@/lib/address";
import { useAdminT } from "@/components/admin/admin-i18n";

export type { AddressValue } from "@/lib/address";

/** Адрес доставки по полям (админка): улица и дом обязательны */
export function AddressFields({
  value,
  onChange,
  errors = {},
}: {
  value: AddressValue;
  onChange: (value: AddressValue) => void;
  errors?: Record<string, string>;
}) {
  const tt = useAdminT();
  const set = (key: AddressField, v: string) => onChange({ ...value, [key]: v });
  const input = (key: AddressField, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <label className="block space-y-1 text-sm font-medium">
      {tt(label)}
      <Input value={value[key]} onChange={(e) => set(key, e.target.value)} aria-invalid={!!errors[key]} {...props} />
      {errors[key] && <span className="block text-xs text-destructive">{tt(errors[key])}</span>}
    </label>
  );
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">{tt("Адрес доставки")}</legend>
      <div className="grid grid-cols-[1fr_6.5rem] gap-3">
        {input("street", "Улица *", { maxLength: 150, placeholder: tt("ул. Штефан чел Маре") })}
        {input("house", "Дом *", { maxLength: 20 })}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {input("apartment", "Квартира", { maxLength: 20 })}
        {input("entrance", "Подъезд", { maxLength: 20 })}
        {input("floor", "Этаж", { maxLength: 10, inputMode: "numeric" })}
      </div>
      {input("intercom", "Домофон / код", { maxLength: 30, autoComplete: "off" })}
    </fieldset>
  );
}
