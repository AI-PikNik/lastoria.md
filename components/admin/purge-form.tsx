"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, TriangleAlert } from "lucide-react";
import { purgeData } from "@/lib/actions/data-purge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAdminT } from "@/components/admin/admin-i18n";

const PHRASE = "УДАЛИТЬ";

function Option({
  checked,
  onChange,
  title,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-start justify-between gap-3 rounded-lg border-2 border-border-strong bg-card p-3 text-sm">
      <span>
        <span className="font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

export function PurgeForm({ stats }: { stats: { orders: number; active: number; customers: number; staff: number } }) {
  const tt = useAdminT();
  const router = useRouter();
  const [orders, setOrders] = React.useState(false);
  const [customers, setCustomers] = React.useState(false);
  const [staff, setStaff] = React.useState(false);
  const [phrase, setPhrase] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  const chosen = orders || customers || staff;
  const ready = chosen && phrase.trim().toUpperCase() === PHRASE && password !== "";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    let result: Awaited<ReturnType<typeof purgeData>>;
    try {
      result = await purgeData({ orders, customers: customers || orders, staff, phrase, password });
    } catch (error) {
      // Сбой связи или сервер обновлён, а страница открыта со старой версией
      result = { ok: false, error: tt("Сервер не ответил ({0}). Обновите страницу (Ctrl+F5) и повторите.", { 0: error instanceof Error ? error.message : tt("ошибка") }) };
    } finally {
      setPending(false);
    }
    setErrors(result.fieldErrors ?? {});
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось очистить данные"), { duration: 15_000 });
      return;
    }
    toast.success(tt(result.summary ?? "Готово"), { duration: 10_000 });
    setOrders(false);
    setCustomers(false);
    setStaff(false);
    setPhrase("");
    setPassword("");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Option
          checked={orders}
          onChange={setOrders}
          title={tt("Вся история заказов — {0}", { 0: stats.orders })}
          hint={tt("Удаляются все заказы{0}, вместе с ними — клиенты и журнал уведомлений. Выручка и аналитика обнулятся. Остатки на складе не меняются.", { 0: stats.active ? tt(", в том числе незавершённые ({0})", { 0: stats.active }) : "" })}
        />
        <Option
          checked={customers || orders}
          onChange={setCustomers}
          disabled={orders}
          title={tt("Все клиенты — {0}", { 0: stats.customers })}
          hint={
            orders
              ? tt("Удаляются вместе с заказами.")
              : tt("Из завершённых и отменённых заказов стираются имя, телефон, e-mail, адрес и комментарий. Суммы остаются для аналитики. Незавершённые заказы не трогаются.")
          }
        />
        <Option
          checked={staff}
          onChange={setStaff}
          title={tt("Все сотрудники, кроме администраторов — {0}", { 0: stats.staff })}
          hint={tt("Удаляются учётки менеджеров зала и операторов. Администраторы (и вы) остаются.")}
        />
      </div>

      {chosen && (
        <div className="space-y-3 rounded-lg border-2 border-destructive/60 bg-destructive/5 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <TriangleAlert className="size-4" /> {tt("Удаление безвозвратно")}
          </p>
          <label className="block space-y-1 text-sm font-medium">
            {tt("Впишите слово")}{" "}<b>{PHRASE}</b>
            <Input value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" aria-invalid={!!errors.phrase} />
            {errors.phrase && <span className="block text-xs text-destructive">{tt(errors.phrase)}</span>}
          </label>
          <label className="block space-y-1 text-sm font-medium">
            {tt("Ваш пароль")}
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
            {errors.password && <span className="block text-xs text-destructive">{tt(errors.password)}</span>}
          </label>
          <Button type="submit" variant="danger" size="lg" disabled={!ready || pending}>
            {pending && <Loader2 className="animate-spin" />} {tt("Удалить безвозвратно")}
          </Button>
        </div>
      )}
    </form>
  );
}
