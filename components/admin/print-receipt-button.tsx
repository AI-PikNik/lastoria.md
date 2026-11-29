"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Printer } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { isAutoPrintEnabled, printReceipt } from "./receipt-print";

/** Кнопка печати (и повторной печати) служебного чека */
export function PrintReceiptButton({
  orderId,
  iconOnly,
  size = "default",
  variant = "outline",
}: {
  orderId: string;
  iconOnly?: boolean;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      type="button"
      size={iconOnly ? "icon" : size}
      variant={variant}
      title="Печать чека"
      aria-label="Печать чека"
      disabled={busy}
      onClick={async (event) => {
        event.stopPropagation();
        setBusy(true);
        await printReceipt(orderId);
        setBusy(false);
        router.refresh();
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Printer />}
      {!iconOnly && "Печать чека"}
    </Button>
  );
}

/** На странице заказа: ?print=auto — напечатать сразу, если на устройстве включена автопечать */
export function AutoPrintOnOpen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const done = React.useRef(false);
  React.useEffect(() => {
    if (done.current || params.get("print") !== "auto") return;
    done.current = true;
    router.replace(`/admin/orders/${orderId}`, { scroll: false });
    if (isAutoPrintEnabled()) {
      toast.info("Печать чека…");
      void printReceipt(orderId, { auto: true }).then(() => router.refresh());
    }
  }, [orderId, params, router]);
  return null;
}
