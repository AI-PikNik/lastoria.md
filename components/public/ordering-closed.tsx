"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getOrderingStatus } from "@/lib/actions/ordering";
import { DAY_KEYS, type OrderingStatus } from "@/lib/order-hours";

/**
 * Принимает ли сайт заказы сейчас. Спрашиваем сервер при открытии и раз в
 * минуту: страницы кэшируются, а время идёт. Сервер всё равно проверит при
 * оформлении.
 */
export function useOrderingStatus(): OrderingStatus | null {
  const [status, setStatus] = React.useState<OrderingStatus | null>(null);
  React.useEffect(() => {
    let alive = true;
    const load = () =>
      getOrderingStatus()
        .then((s) => alive && setStatus(s))
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return status;
}

/** Название дня недели на языке сайта (5 января 2026 — понедельник) */
function weekdayName(locale: string, day: (typeof DAY_KEYS)[number]): string {
  const date = new Date(Date.UTC(2026, 0, 5 + DAY_KEYS.indexOf(day), 12));
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(date);
}

/** Плашка «Сейчас заказы на сайте не принимаются» с временем, когда приём начнётся */
export function OrderingClosedNotice({ status }: { status: OrderingStatus | null }) {
  const t = useTranslations("ordering");
  const locale = useLocale();
  if (!status || status.open) return null;
  const next = status.next;
  const when = !next
    ? ""
    : next.inDays === 0
      ? t("reopenToday", { time: next.time })
      : next.inDays === 1
        ? t("reopenTomorrow", { time: next.time })
        : t("reopenDay", { day: weekdayName(locale, next.day), time: next.time });
  return (
    <div role="status" className="flex gap-3 rounded-lg border-2 border-primary/40 bg-primary/5 p-4 text-sm">
      <Clock className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <div>
        <p className="font-semibold">{t("closedTitle")}</p>
        {when && <p>{when}</p>}
        <p className="text-muted-foreground">{t("closedHint")}</p>
      </div>
    </div>
  );
}
