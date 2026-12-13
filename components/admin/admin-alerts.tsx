"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, BellOff, Printer, Settings2, Volume2 } from "lucide-react";
import { getOrdersStamp } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  isAndroidDevice,
  isAutoPrintEnabled,
  isReceiptFitEnabled,
  isSilentPrintEnabled,
  setAutoPrintEnabled,
  setReceiptFitEnabled,
  setSilentPrintEnabled,
} from "./receipt-print";
import { useAdminT } from "@/components/admin/admin-i18n";

const POLL_MS = 15_000;
const REPEAT_MS = 60_000;
export const ORDERS_CHANGED_EVENT = "lastoria:orders-changed";

/** Настройки этого устройства (браузера): хранятся в localStorage */
const KEYS = { sound: "lastoria:sound", repeat: "lastoria:sound-repeat" } as const;
const read = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
};
const write = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // приватный режим
  }
};

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext | null {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx ??= new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Двухтональный сигнал «новый заказ» (без звуковых файлов) */
function chime() {
  const ctx = getAudio();
  if (!ctx || ctx.state !== "running") return false;
  [880, 1175].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + i * 0.22;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.55);
  });
  return true;
}

/**
 * Опрос новых заказов на любой странице админки: всплывающее уведомление и
 * звук о новом заказе, повтор сигнала, пока есть неподтверждённые (по желанию).
 * Дашборд и список заказов обновляются по событию ORDERS_CHANGED_EVENT.
 */
export function AdminAlerts() {
  const tt = useAdminT();
  const router = useRouter();
  const [sound, setSound] = React.useState(true);
  const [repeat, setRepeat] = React.useState(false);
  const [autoPrint, setAutoPrint] = React.useState(false);
  const [receiptFit, setReceiptFit] = React.useState(false);
  const [silentPrint, setSilentPrint] = React.useState(false);
  const [android, setAndroid] = React.useState(false);
  const [unlocked, setUnlocked] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const state = React.useRef<{ stamp: string | null; pending: number }>({ stamp: null, pending: 0 });
  const prefs = React.useRef({ sound: true, repeat: false });

  React.useEffect(() => {
    const s = read(KEYS.sound, true);
    const r = read(KEYS.repeat, false);
    prefs.current = { sound: s, repeat: r };
    // Настройки устройства читаются только в браузере — после первой отрисовки
    queueMicrotask(() => {
      setSound(s);
      setRepeat(r);
      setAutoPrint(isAutoPrintEnabled());
      setReceiptFit(isReceiptFitEnabled());
      setSilentPrint(isSilentPrintEnabled());
      setAndroid(isAndroidDevice());
    });
    // Браузеры разрешают звук только после касания страницы
    const unlock = () => {
      const ctx = getAudio();
      void ctx?.resume().then(() => setUnlocked(ctx.state === "running"));
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  React.useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const { stamp, pending } = await getOrdersStamp();
        if (stopped) return;
        const prev = state.current;
        if (prev.stamp !== null && stamp !== prev.stamp) {
          if (pending > prev.pending) {
            toast.info(tt("Новый заказ ожидает подтверждения"), {
              duration: 15_000,
              action: { label: tt("Открыть"), onClick: () => router.push("/admin") },
            });
            if (prefs.current.sound) chime();
          }
        }
        state.current = { stamp, pending };
        window.dispatchEvent(new CustomEvent(ORDERS_CHANGED_EVENT, { detail: { stamp, pending, checkedAt: Date.now() } }));
      } catch {
        // сеть пропала — попробуем в следующий раз
      }
    };
    void tick();
    const poll = window.setInterval(tick, POLL_MS);
    const remind = window.setInterval(() => {
      if (prefs.current.sound && prefs.current.repeat && state.current.pending > 0 && document.visibilityState === "visible") chime();
    }, REPEAT_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stopped = true;
      window.clearInterval(poll);
      window.clearInterval(remind);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, tt]);

  const toggleSound = (on: boolean) => {
    setSound(on);
    prefs.current.sound = on;
    write(KEYS.sound, on);
    if (on) void getAudio()?.resume().then(() => chime());
  };
  const toggleRepeat = (on: boolean) => {
    setRepeat(on);
    prefs.current.repeat = on;
    write(KEYS.repeat, on);
  };
  const toggleAutoPrint = (on: boolean) => {
    setAutoPrint(on);
    setAutoPrintEnabled(on);
  };

  return (
    <div className="relative flex items-center gap-1">
      {/* Подсказка — под колокольчиком и вне потока: когда она исчезает после первого касания,
          кнопки шапки не сдвигаются из-под пальца (иначе первое нажатие уходит мимо) */}
      {sound && !unlocked && (
        <span className="pointer-events-none absolute right-0 top-full z-20 mt-1 hidden whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 shadow-sm sm:inline">
          {tt("Коснитесь страницы — включится звук")}
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => toggleSound(!sound)}
        title={sound ? tt("Звук о новых заказах включён") : tt("Звук выключен")}
        aria-label={sound ? tt("Выключить звук о новых заказах") : tt("Включить звук о новых заказах")}
        aria-pressed={sound}
      >
        {sound ? <Bell /> : <BellOff className="text-muted-foreground" />}
      </Button>
      {autoPrint && <Printer className="size-4 text-success" aria-label={tt("Автопечать включена")} />}
      <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(true)} title={tt("Настройки этого устройства")} aria-label={tt("Настройки этого устройства")}>
        <Settings2 />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tt("Это устройство")}</DialogTitle>
            <DialogDescription>{tt("Настройки сохраняются только в этом браузере: на планшете кухни и телефоне курьера — свои.")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Row title={tt("Звук о новых заказах")} hint={tt("Сигнал и уведомление на любой странице админки")} checked={sound} onChange={toggleSound} />
            <Row title={tt("Повторять сигнал каждую минуту")} hint={tt("Пока есть неподтверждённые заказы")} checked={repeat} onChange={toggleRepeat} disabled={!sound} />
            <Button type="button" variant="outline" onClick={() => void getAudio()?.resume().then(() => chime() || toast.error(tt("Звук не включился — коснитесь страницы и попробуйте снова")))}>
              <Volume2 /> {tt("Проверить звук")}
            </Button>
            <Row
              title={tt("Автопечать чека")}
              hint={tt("Служебный чек печатается сам после «Подтвердить заказ» и при оформлении нового заказа. Включайте на устройстве, к которому подключён принтер.")}
              checked={autoPrint}
              onChange={toggleAutoPrint}
            />
            {android && (
              <Row
                title={tt("Чек по ширине бумаги принтера (Android)")}
                hint={tt("На Android включено само: ширину страницы задаёт приложение печати (Open ESC/POS, RawBT), а перед обрезкой лента протягивается. На компьютере с драйвером Windows — выключено.")}
                checked={receiptFit}
                onChange={(on) => {
                  setReceiptFitEnabled(on);
                  setReceiptFit(on);
                }}
              />
            )}
            {android && (
              <Row
                title={tt("Печать без окна (Open ESC/POS)")}
                hint={tt("Чек сразу уходит на принтер, выбранный в Open ESC/POS по умолчанию, — без окна печати Android. В приложении: Media type «Label» (обрезка), Bottom margin 0.")}
                checked={silentPrint}
                onChange={(on) => {
                  setSilentPrintEnabled(on);
                  setSilentPrint(on);
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({
  title,
  hint,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
      <span>
        <span className="font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}
