"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Link2, Loader2, RefreshCw, Send, Unlink } from "lucide-react";
import {
  connectTelegramBot,
  createTelegramLink,
  disconnectTelegram,
  saveStaffNotify,
  sendGroupTest,
  sendTestNotification,
} from "@/lib/actions/staff-notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface StaffNotifyValues {
  telegramChatId: string;
  notifyEmail: string;
  notifyNewOrders: boolean;
  notifyCancelled: boolean;
  notifyLowStock: boolean;
}

/** Личные уведомления сотрудника: Telegram, e-mail и что получать */
export function StaffNotifyForm({
  userId,
  initial,
  telegramReady,
  stockAlerts = true,
  onSaved,
}: {
  /** null — свой профиль */
  userId: string | null;
  initial: StaffNotifyValues;
  telegramReady: boolean;
  /** Показывать «Пора закупить» (у оператора склада нет) */
  stockAlerts?: boolean;
  onSaved?: () => void;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [v, setV] = React.useState(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState<string | null>(null);
  const set = <K extends keyof StaffNotifyValues>(key: K, value: StaffNotifyValues[K]) => setV((p) => ({ ...p, [key]: value }));

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string; url?: string; fieldErrors?: Record<string, string> }>, success?: string) => {
    setBusy(key);
    const result = await fn();
    setBusy(null);
    setErrors(result.fieldErrors ?? {});
    if (!result.ok) toast.error(tt(result.error ?? tt("Ошибка")));
    else if (result.error || success) toast.success(tt(result.error ?? success!));
    return result;
  };

  const save = async () => {
    const result = await run("save", () => saveStaffNotify(userId, v), tt("Уведомления сохранены"));
    if (result.ok) {
      router.refresh();
      onSaved?.();
    }
  };

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-lg border-2 border-border-strong p-3">
        <h3 className="flex items-center gap-2 font-semibold">Telegram</h3>
        {v.telegramChatId ? (
          <p className="text-sm text-success">{tt("Подключён · chat ID")}{" "}{v.telegramChatId}</p>
        ) : (
          <p className="text-sm text-muted-foreground">{tt("Не подключён")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!telegramReady || busy !== null}
            onClick={async () => {
              const result = await run("link", () => createTelegramLink(userId));
              if (result.ok && result.url) {
                window.open(result.url, "_blank", "noopener");
                toast.info(tt("В Telegram нажмите «Start», затем вернитесь и нажмите «Обновить»"), { duration: 15_000 });
              }
            }}
          >
            {busy === "link" ? <Loader2 className="animate-spin" /> : <Link2 />} {tt("Подключить Telegram")}
          </Button>
          <Button type="button" variant="outline" onClick={() => router.refresh()}>
            <RefreshCw /> {tt("Обновить")}
          </Button>
          {v.telegramChatId && (
            <Button
              type="button"
              variant="danger"
              disabled={busy !== null}
              onClick={async () => {
                const result = await run("unlink", () => disconnectTelegram(userId), tt("Telegram отключён"));
                if (result.ok) set("telegramChatId", "");
              }}
            >
              <Unlink /> {tt("Отключить")}
            </Button>
          )}
        </div>
        {!telegramReady && <p className="text-xs text-muted-foreground">{tt("Бот не настроен — нужен TELEGRAM_BOT_TOKEN в .env (README, раздел Telegram).")}</p>}
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{tt("Ввести chat ID вручную")}</summary>
          <Input
            className="mt-2"
            value={v.telegramChatId}
            onChange={(e) => set("telegramChatId", e.target.value)}
            placeholder="123456789"
            inputMode="numeric"
            aria-invalid={!!errors.telegramChatId}
          />
          {errors.telegramChatId && <span className="block text-xs text-destructive">{tt(errors.telegramChatId)}</span>}
        </details>
      </section>

      <label className="block space-y-1 text-sm font-medium">
        {tt("E-mail для уведомлений")}
        <Input type="email" value={v.notifyEmail} onChange={(e) => set("notifyEmail", e.target.value)} placeholder="name@example.com" aria-invalid={!!errors.notifyEmail} />
        {errors.notifyEmail && <span className="block text-xs text-destructive">{tt(errors.notifyEmail)}</span>}
      </label>

      <div className="space-y-2">
        <p className="text-sm font-semibold">{tt("Что присылать")}</p>
        {(
          [
            ["notifyNewOrders", "Новые заказы", "С сайта, по телефону и в зале"],
            ["notifyCancelled", "Отмены заказов", "Когда заказ отменён"],
            ["notifyLowStock", "Пора закупить", "Остаток на складе ниже минимума"],
          ] as const
        )
          .filter(([key]) => stockAlerts || key !== "notifyLowStock")
          .map(([key, title, hint]) => [key, tt(title), tt(hint)] as const)
          .map(([key, title, hint]) => (
          <label key={key} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
            <span>
              <span className="font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
            <Switch checked={v[key]} onCheckedChange={(on) => set(key, on)} />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={save} disabled={busy !== null}>
          {busy === "save" ? <Loader2 className="animate-spin" /> : <BellRing />} {tt("Сохранить")}
        </Button>
        <Button type="button" variant="outline" disabled={busy !== null} onClick={() => run("test", () => sendTestNotification(userId))}>
          {busy === "test" ? <Loader2 className="animate-spin" /> : <Send />} {tt("Пробное уведомление")}
        </Button>
      </div>
    </div>
  );
}

/** Настройки → Уведомления: подключить webhook бота (один раз) */
export function ConnectBotButton() {
  const tt = useAdminT();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const result = await connectTelegramBot();
        setBusy(false);
        if (result.ok) toast.success(tt(result.error ?? tt("Бот подключён")));
        else toast.error(tt(result.error ?? tt("Не удалось подключить бота")));
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Link2 />} {tt("Подключить бота к сайту")}
    </Button>
  );
}

/** Настройки → Уведомления: пробное сообщение в общий чат и темы (значения из формы) */
export function GroupTestButton({ chatId, threadId, stockThreadId }: { chatId: string; threadId: string; stockThreadId: string }) {
  const tt = useAdminT();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await sendGroupTest({ chatId, threadId, stockThreadId });
          if (result.ok) toast.success(tt(result.error ?? tt("Отправлено")));
          else toast.error(tt(result.error ?? tt("Не удалось отправить")), { duration: 15_000 });
        } catch {
          toast.error(tt("Сервер не ответил — обновите страницу и повторите"));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Send />} {tt("Проверить общий чат")}
    </Button>
  );
}
