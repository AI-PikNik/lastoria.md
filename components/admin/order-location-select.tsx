"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setOrderLocation } from "@/lib/actions/orders";
import { NativeSelect } from "@/components/ui/native-select";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

/** Смена заведения заказа: у подтверждённого заказа ингредиенты переносятся между складами */
export function OrderLocationSelect({
  orderId,
  value,
  locations,
  stockApplied,
}: {
  orderId: string;
  value: string;
  locations: { id: string; name: string }[];
  /** Ингредиенты уже списаны (заказ подтверждён) */
  stockApplied: boolean;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const change = async (next: string) => {
    if (!next || next === value) return;
    if (stockApplied && !(await askConfirm(tt("Ингредиенты вернутся на склад прежнего заведения и спишутся со склада нового. Продолжить?")))) return;
    setPending(true);
    const result = await setOrderLocation(orderId, next);
    setPending(false);
    if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
    else toast.success(tt("Заведение заказа изменено"));
    router.refresh();
  };

  return (
    <NativeSelect aria-label={tt("Заведение")} className="h-8 w-auto max-w-56 text-sm" value={value} disabled={pending} onChange={(e) => change(e.target.value)}>
      {!value && <option value="">{tt("— не выбрано —")}</option>}
      {locations.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </NativeSelect>
  );
}
