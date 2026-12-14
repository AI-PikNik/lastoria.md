"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAutoPrintEnabled, printReceipt } from "./receipt-print";
import { confirmOrder, cancelOrder, advanceOrder } from "@/lib/actions/orders";
import { nextOrderStatus, ORDER_STATUS_LABELS } from "@/lib/constants";
import type { FulfillmentType, OrderStatus } from "@/lib/generated/prisma/client";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

/**
 * Кнопки смены статуса. Подтвердить — зелёная, следующий статус — винная,
 * отменить — с красной рамкой; у каждой иконка, чтобы не перепутать.
 */
export function OrderActions({
  id,
  status,
  fulfillment,
  size = "lg",
}: {
  id: string;
  status: OrderStatus;
  /** Способ получения: «В пути» — только у доставки */
  fulfillment: FulfillmentType;
  /** default — компактнее, для карточек на дашборде */
  size?: "default" | "lg";
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [pending, setPending] = React.useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
    setPending(key);
    const result = await fn();
    setPending(null);
    if (!result.ok) {
      toast.error(tt(result.error ?? tt("Не удалось выполнить действие")));
      return;
    }
    toast.success(tt(success));
    // После подтверждения — служебный чек, если на этом устройстве включена автопечать
    if (key === "confirm" && isAutoPrintEnabled()) await printReceipt(id, { auto: true });
    router.refresh();
  };

  const next = nextOrderStatus(status, fulfillment);
  const isTerminal = status === "COMPLETED" || status === "CANCELLED";
  const spin = <Loader2 className="animate-spin" aria-hidden="true" />;

  if (isTerminal) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {status === "PENDING_CONFIRMATION" ? (
        <Button
          size={size}
          variant="success"
          disabled={pending !== null}
          onClick={() => run("confirm", () => confirmOrder(id), tt("Заказ подтверждён"))}
        >
          {pending === "confirm" ? spin : <CheckCircle2 aria-hidden="true" />}
          {tt("Подтвердить заказ")}
        </Button>
      ) : (
        next && (
          <Button
            size={size}
            disabled={pending !== null}
            onClick={() => run("advance", () => advanceOrder(id), tt("Статус: {0}", { 0: tt(ORDER_STATUS_LABELS[next]) }))}
          >
            {pending === "advance" ? spin : <ArrowRight aria-hidden="true" />}
            {tt(ORDER_STATUS_LABELS[next])}
          </Button>
        )
      )}
      <Button
        size={size}
        variant="danger"
        disabled={pending !== null}
        onClick={async () => {
          if (await askConfirm(tt("Отменить заказ? Клиент получит уведомление, если указал email."))) {
            run("cancel", () => cancelOrder(id), tt("Заказ отменён"));
          }
        }}
      >
        {pending === "cancel" ? spin : <XCircle aria-hidden="true" />}
        {tt("Отменить")}
      </Button>
    </div>
  );
}
