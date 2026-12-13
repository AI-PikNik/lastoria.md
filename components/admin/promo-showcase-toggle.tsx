"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { togglePromoShowcase } from "@/lib/actions/promos";
import { Button } from "@/components/ui/button";
import { useAdminT } from "@/components/admin/admin-i18n";

/** «На сайте»: показать или скрыть акцию в разделе «Акции» — скидка при этом работает как прежде */
export function PromoShowcaseToggle({ id, shown, blockedReason }: { id: string; shown: boolean; blockedReason: string | null }) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const disabled = pending || (!shown && !!blockedReason);

  const toggle = async () => {
    setPending(true);
    const result = await togglePromoShowcase(id, !shown);
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось изменить"));
      return;
    }
    toast.success(tt(shown ? "Скрыто с сайта — скидка продолжает работать" : "Показано в разделе «Акции»"));
    router.refresh();
  };

  const title = tt(!shown && blockedReason ? blockedReason : shown ? "Показана в разделе «Акции» — нажмите, чтобы скрыть" : "Скрыта — нажмите, чтобы показать в разделе «Акции»");
  return (
    <Button type="button" variant={shown ? "secondary" : "outline"} size="sm" onClick={toggle} disabled={disabled} title={title} aria-label={title} aria-pressed={shown}>
      {pending ? <Loader2 className="animate-spin" /> : shown ? <Eye /> : <EyeOff />}
      {shown ? tt("На сайте") : tt("Скрыта")}
    </Button>
  );
}
