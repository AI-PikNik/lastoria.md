"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Printer, X } from "lucide-react";
import { isReceiptFitEnabled, isSilentPrintEnabled, printReceipt } from "./receipt-print";
import { recordReceiptPrint } from "@/lib/actions/receipt";
import { Button } from "@/components/ui/button";
import { useAdminT } from "@/components/admin/admin-i18n";

/** Панель над чеком, открытым в отдельной вкладке (при печати не видна) */
export function ReceiptToolbar({ orderId, width, fit }: { orderId: string; width: number; fit: boolean }) {
  const tt = useAdminT();
  const router = useRouter();
  const pathname = usePathname();
  // Устройство с режимом «по ширине бумаги» (Android) — открываем чек в этом режиме
  React.useEffect(() => {
    if (fit !== isReceiptFitEnabled()) router.replace(`${pathname}?fit=${isReceiptFitEnabled() ? 1 : 0}`);
  }, [fit, pathname, router]);

  return (
    <div className="no-print mx-auto mb-3 flex w-[min(100%,24rem)] items-center justify-between gap-2 px-2">
      <span className="text-sm text-muted-foreground">{fit ? tt("По ширине бумаги принтера") : tt("Лента {0} мм", { 0: width })}</span>
      <div className="flex gap-2">
        <Button
          onClick={() => {
            // Android + Open ESC/POS без окна — тем же способом, что и кнопка «Печать чека»
            if (isSilentPrintEnabled()) {
              void printReceipt(orderId);
              return;
            }
            window.print();
            void recordReceiptPrint(orderId);
          }}
        >
          <Printer /> {tt("Печать")}
        </Button>
        <Button variant="outline" onClick={() => window.close()} aria-label={tt("Закрыть")}>
          <X />
        </Button>
      </div>
    </div>
  );
}
