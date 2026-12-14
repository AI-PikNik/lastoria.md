"use client";

import { DAY_KEYS, type DayKey, type OrderHours } from "@/lib/order-hours";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useAdminT } from "@/components/admin/admin-i18n";
import { cn } from "@/lib/utils";
import { CopyCheck } from "lucide-react";

const DAY_LABELS: Record<DayKey, string> = {
  mon: "Понедельник",
  tue: "Вторник",
  wed: "Среда",
  thu: "Четверг",
  fri: "Пятница",
  sat: "Суббота",
  sun: "Воскресенье",
};

/** Часы приёма заказов на сайте по дням недели */
export function OrderHoursEditor({ value, onChange }: { value: OrderHours; onChange: (value: OrderHours) => void }) {
  const tt = useAdminT();
  const setDay = (key: DayKey, patch: Partial<OrderHours["days"][DayKey]>) =>
    onChange({ ...value, days: { ...value.days, [key]: { ...value.days[key], ...patch } } });
  const copyMonday = () =>
    onChange({ ...value, days: Object.fromEntries(DAY_KEYS.map((d) => [d, { ...value.days.mon }])) as OrderHours["days"] });

  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3 text-sm">
        <span>
          <span className="font-medium">{tt("Принимать заказы на сайте только в эти часы")}</span>
          <span className="block text-xs text-muted-foreground">
            {tt("Вне этих часов корзина и оформление показывают «Сейчас заказы на сайте не принимаются» и время, когда приём начнётся. Заказы из админки (телефон, зал, мероприятия) можно оформлять всегда. Выключено — сайт принимает заказы круглосуточно.")}
          </span>
        </span>
        <Switch checked={value.enabled} onCheckedChange={(enabled) => onChange({ ...value, enabled })} />
      </label>

      {/* Пока расписание выключено, его поля не меняются — чтобы не путать */}
      <fieldset disabled={!value.enabled} className={cn("space-y-3", !value.enabled && "opacity-60")}>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {tt("Перестать принимать заказы за")}
          <Input
            type="number"
            min={0}
            max={180}
            value={value.cutoffMinutes}
            onChange={(e) => onChange({ ...value, cutoffMinutes: Math.min(Math.max(Number(e.target.value) || 0, 0), 180) })}
            className="w-20"
            aria-label={tt("Минут до закрытия")}
          />
          {tt("мин до закрытия (0 — до самого закрытия)")}
        </label>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] max-w-3xl text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 font-normal">{tt("День")}</th>
                <th className="py-1 font-normal">{tt("Выходной")}</th>
                <th className="py-1 font-normal">{tt("С")}</th>
                <th className="py-1 font-normal">{tt("До")}</th>
                <th className="py-1 font-normal" />
              </tr>
            </thead>
            <tbody>
              {DAY_KEYS.map((key) => {
                const d = value.days[key];
                return (
                  <tr key={key} className="border-t border-border">
                    <td className="py-1.5 pr-2">{tt(DAY_LABELS[key])}</td>
                    <td className="py-1.5 pr-2">
                      <Switch checked={d.closed} onCheckedChange={(closed) => setDay(key, { closed })} aria-label={tt("{0}: выходной", { 0: tt(DAY_LABELS[key]) })} />
                    </td>
                    <td className="py-1 pr-2">
                      <Input type="time" value={d.open} disabled={d.closed} onChange={(e) => setDay(key, { open: e.target.value })} aria-label={tt("{0}: с", { 0: tt(DAY_LABELS[key]) })} className="w-32" />
                    </td>
                    <td className="py-1 pr-2">
                      <Input type="time" value={d.close} disabled={d.closed} onChange={(e) => setDay(key, { close: e.target.value })} aria-label={tt("{0}: до", { 0: tt(DAY_LABELS[key]) })} className="w-32" />
                    </td>
                    <td className="py-1">
                      {/* Кнопка — в строке понедельника: видно, откуда копируются часы */}
                      {key === "mon" && (
                        <Button type="button" variant="outline" size="sm" onClick={copyMonday}>
                          <CopyCheck /> {tt("Скопировать на все дни")}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          {tt("Время — по Кишинёву. Закрытие после полуночи задаётся как обычно: с 18:00 до 02:00. Текст «Часы работы» на сайте меняется отдельно, в разделе «Ресторан».")}
        </p>
      </fieldset>
    </div>
  );
}
