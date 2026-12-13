"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

export function DeleteButton({
  action,
  confirmText = "Удалить?",
}: {
  action: () => Promise<ActionResult>;
  confirmText?: string;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const handleClick = async () => {
    if (!(await askConfirm(tt(confirmText)))) return;
    setPending(true);
    const result = await action();
    setPending(false);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось удалить"));
      return;
    }
    toast.success(tt("Удалено"));
    router.refresh();
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={pending}
      onClick={handleClick}
      aria-label={tt("Удалить")}
    >
      <Trash2 className="h-4 w-4 text-destructive" />
    </Button>
  );
}
