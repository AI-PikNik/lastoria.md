"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ORDERS_CHANGED_EVENT } from "./admin-alerts";
import { useAdminT } from "@/components/admin/admin-i18n";

/**
 * Автообновление дашборда и списка заказов: опрос делает AdminAlerts (в шапке
 * админки, каждые 15 с), здесь — обновление страницы при изменениях заказов.
 */
export function LiveOrders({ initialStamp }: { initialStamp: string; initialPending: number }) {
  const tt = useAdminT();
  const router = useRouter();
  const stampRef = React.useRef(initialStamp);
  const [lastCheck, setLastCheck] = React.useState("");

  React.useEffect(() => {
    stampRef.current = initialStamp;
  }, [initialStamp]);

  React.useEffect(() => {
    const onChange = (event: Event) => {
      const { stamp, checkedAt } = (event as CustomEvent<{ stamp: string; checkedAt: number }>).detail;
      setLastCheck(new Date(checkedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      if (stamp !== stampRef.current) {
        stampRef.current = stamp;
        router.refresh();
      }
    };
    window.addEventListener(ORDERS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(ORDERS_CHANGED_EVENT, onChange);
  }, [router]);

  return (
    // Строка не переносится и «проверено в …» на телефоне скрыто — иначе после загрузки шапка растёт и сдвигает страницу
    <p className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground" aria-live="polite">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-success" />
      </span>
      {tt("Автообновление каждые 15 с")}
      <span className="hidden min-w-[9.5rem] sm:inline">{lastCheck ? tt(" · проверено в {0}", { 0: lastCheck }) : ""}</span>
    </p>
  );
}
