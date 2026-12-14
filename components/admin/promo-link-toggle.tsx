"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { togglePromoLink } from "@/lib/actions/promo-links";
import { useAdminT } from "@/components/admin/admin-i18n";

export function PromoLinkToggle({ id, isActive, clicks = 0 }: { id: string; isActive: boolean; clicks?: number }) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const handleChange = async (checked: boolean) => {
    // Выключение используемой ссылки: напечатанные QR начнут вести на главную
    if (!checked && clicks > 0) {
      const ok = window.confirm(
        tt("Выключить ссылку? По ней уже {0} переходов: напечатанные QR-коды и ссылки в рекламе будут вести на главную страницу без акции. Включить обратно можно в любой момент.", { 0: clicks })
      );
      if (!ok) return;
    }
    setPending(true);
    const result = await togglePromoLink(id, checked);
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось изменить статус"));
      return;
    }
    router.refresh();
  };

  return (
    <Switch checked={isActive} onCheckedChange={handleChange} disabled={pending} aria-label={tt("Ссылка работает")} />
  );
}
