"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DeleteButton } from "@/components/admin/delete-button";
import { toggleProductActive, deleteProduct } from "@/lib/actions/products";
import { useAdminT } from "@/components/admin/admin-i18n";

export function ProductRowActions({
  id,
  name,
  isActive,
}: {
  id: string;
  name: string;
  isActive: boolean;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const handleToggle = async (checked: boolean) => {
    setPending(true);
    const result = await toggleProductActive(id, checked);
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось изменить статус"));
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex items-center justify-end gap-2">
      <Switch checked={isActive} onCheckedChange={handleToggle} disabled={pending} aria-label={tt("Активен")} />
      <Button asChild variant="outline" size="sm">
        <Link href={`/admin/products/${id}`}>{tt("Изменить")}</Link>
      </Button>
      <DeleteButton action={deleteProduct.bind(null, id)} confirmText={tt("Удалить товар «{0}»?", { 0: name })} />
    </div>
  );
}
