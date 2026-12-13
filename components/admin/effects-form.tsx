"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Snowflake } from "lucide-react";
import { saveEffects } from "@/lib/actions/settings";
import { chisinauMonthDay, inSeason, type EffectsConfig, type SnowIntensity } from "@/lib/effects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useAdminT } from "@/components/admin/admin-i18n";

/** «ММ-ДД» ⇄ «ДД.ММ» для ввода */
const toInput = (md: string) => md.split("-").reverse().join(".");
const fromInput = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[./-](\d{1,2})$/);
  return m ? `${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
};

/** Модули оформления: каждый включается отдельно и действует в своём периоде */
export function EffectsForm({ initial }: { initial: EffectsConfig }) {
  const tt = useAdminT();
  const router = useRouter();
  const [snow, setSnow] = React.useState(initial.snow);
  const [from, setFrom] = React.useState(toInput(initial.snow.from));
  const [to, setTo] = React.useState(toInput(initial.snow.to));
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fromMd = fromInput(from);
  const toMd = fromInput(to);
  const nowInSeason = fromMd && toMd ? inSeason(chisinauMonthDay(), fromMd, toMd) : false;

  const save = async () => {
    setPending(true);
    setError(null);
    const result = await saveEffects({ snow: { ...snow, from: fromMd, to: toMd } });
    setPending(false);
    if (!result.ok) {
      setError(tt(result.error ?? "Ошибка"));
      return;
    }
    toast.success(tt("Сохранено — сайт обновится в течение минуты"));
    router.refresh();
  };

  return (
    <section className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700">
            <Snowflake className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">{tt("Снежинки")}</h2>
            <p className="text-sm text-muted-foreground">
              {tt("Падающие снежинки поверх сайта. Лёгкие: появляются после загрузки страницы и не влияют на скорость; у посетителей, которые в системе выбрали «уменьшить движение», не показываются.")}
            </p>
          </div>
        </div>
        <Switch checked={snow.enabled} onCheckedChange={(on) => setSnow((s) => ({ ...s, enabled: on }))} aria-label={tt("Снежинки")} />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm font-medium">
          {tt("С (день.месяц)")}
          <Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="01.12" inputMode="numeric" maxLength={5} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {tt("По (день.месяц)")}
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="15.01" inputMode="numeric" maxLength={5} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {tt("Сколько снега")}
          <NativeSelect value={snow.intensity} onChange={(e) => setSnow((s) => ({ ...s, intensity: e.target.value as SnowIntensity }))}>
            <option value="light">{tt("Немного")}</option>
            <option value="normal">{tt("Обычно")}</option>
            <option value="heavy">{tt("Снегопад")}</option>
          </NativeSelect>
        </label>
      </div>
      <label className="flex items-center justify-between gap-3 text-sm">
        {tt("Показывать на телефонах")}
        <Switch checked={snow.mobile} onCheckedChange={(on) => setSnow((s) => ({ ...s, mobile: on }))} />
      </label>
      <p className="text-xs text-muted-foreground">
        {tt("Период может переходить через Новый год (01.12 — 15.01). Вне периода снежинок нет, даже если модуль включён — выключать вручную после праздников не нужно.")}{" "}
        {snow.enabled && fromMd && toMd && (
          <b className={nowInSeason ? "text-success" : "text-muted-foreground"}>
            {nowInSeason ? tt("Сейчас снег идёт.") : tt("Сейчас вне периода — снега нет.")}
          </b>
        )}
      </p>
      {error && <p className="text-sm text-destructive">{tt(error)}</p>}
      <Button onClick={save} disabled={pending || !fromMd || !toMd}>
        {pending && <Loader2 className="animate-spin" />} {tt("Сохранить")}
      </Button>
    </section>
  );
}
