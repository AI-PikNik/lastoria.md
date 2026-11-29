"use client";

import { Printer, X } from "lucide-react";
import { recordReceiptPrint } from "@/lib/actions/receipt";
import { Button } from "@/components/ui/button";

/** Панель над чеком, открытым в отдельной вкладке (при печати не видна) */
export function ReceiptToolbar({ orderId, width }: { orderId: string; width: number }) {
  return (
    <div className="no-print mx-auto mb-3 flex w-[min(100%,24rem)] items-center justify-between gap-2 px-2">
      <span className="text-sm text-muted-foreground">Лента {width} мм</span>
      <div className="flex gap-2">
        <Button
          onClick={() => {
            window.print();
            void recordReceiptPrint(orderId);
          }}
        >
          <Printer /> Печать
        </Button>
        <Button variant="outline" onClick={() => window.close()} aria-label="Закрыть">
          <X />
        </Button>
      </div>
    </div>
  );
}
