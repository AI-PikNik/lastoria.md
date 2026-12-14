"use client";

import { toast } from "sonner";
import { getReceiptPrintHtml, recordReceiptPrint } from "@/lib/actions/receipt";
import { buildPrintIntentUrl } from "@/lib/print-intent";
import { adminT } from "./admin-i18n";

const AUTOPRINT_KEY = "lastoria:autoprint";
const FIT_KEY = "lastoria:receipt-fit";
const SILENT_KEY = "lastoria:receipt-silent";

/** Автопечать чека после подтверждения — включается на каждом устройстве отдельно */
export function isAutoPrintEnabled(): boolean {
  try {
    return localStorage.getItem(AUTOPRINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAutoPrintEnabled(on: boolean) {
  try {
    localStorage.setItem(AUTOPRINT_KEY, on ? "1" : "0");
  } catch {
    // приватный режим — настройка не сохранится
  }
}

/**
 * «Чек по ширине бумаги из приложения печати» (Android: Open ESC/POS, RawBT):
 * страница чека без фиксированных 80/58 мм — иначе Chrome сжимает чек под
 * ширину бумаги приложения и он печатается уменьшенным.
 */
export function isAndroidDevice(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/** Настройка устройства (только Android); не задана — включено. На компьютере всегда выключено */
export function isReceiptFitEnabled(): boolean {
  if (!isAndroidDevice()) return false;
  try {
    const stored = localStorage.getItem(FIT_KEY);
    if (stored === "1" || stored === "0") return stored === "1";
  } catch {
    // нет доступа к хранилищу — по типу устройства
  }
  return isAndroidDevice();
}

export function setReceiptFitEnabled(on: boolean) {
  try {
    localStorage.setItem(FIT_KEY, on ? "1" : "0");
  } catch {
    // приватный режим — настройка не сохранится
  }
}

/** Печать без окна через Open ESC/POS (только Android) — включается на устройстве */
export function isSilentPrintEnabled(): boolean {
  try {
    return isAndroidDevice() && localStorage.getItem(SILENT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSilentPrintEnabled(on: boolean) {
  try {
    localStorage.setItem(SILENT_KEY, on ? "1" : "0");
  } catch {
    // приватный режим — настройка не сохранится
  }
}

async function printSilently(orderId: string, auto: boolean): Promise<void> {
  const result = await getReceiptPrintHtml(orderId);
  if (!result.ok || !result.pages?.length) {
    toast.error(adminT()(result.error ?? "Не удалось подготовить чек"));
    return;
  }
  window.location.href = await buildPrintIntentUrl(result.pages);
  void recordReceiptPrint(orderId, auto);
  // Если браузер не передал чек в приложение (например, прошло слишком много
  // времени после нажатия) — повтор одним касанием
  toast.success(adminT()("Чек отправлен на принтер"), {
    duration: 8000,
    action: { label: adminT()("Не напечатался? Повторить"), onClick: () => void printSilently(orderId, false) },
  });
}

/** Адрес чека с учётом настройки этого устройства */
export function receiptUrl(orderId: string, embed = false): string {
  const params = new URLSearchParams();
  if (embed) params.set("embed", "1");
  params.set("fit", isReceiptFitEnabled() ? "1" : "0");
  const query = params.toString();
  return `/admin/receipt/${orderId}${query ? `?${query}` : ""}`;
}

/**
 * Печать служебного чека без ухода со страницы: чек грузится в скрытый
 * iframe и печатается из него. В Chrome/Edge с ключом --kiosk-printing —
 * без окна печати (см. README).
 */
export function printReceipt(orderId: string, options: { auto?: boolean } = {}): Promise<void> {
  if (isSilentPrintEnabled()) return printSilently(orderId, options.auto ?? false);
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.src = receiptUrl(orderId, true);
    const cleanup = () => setTimeout(() => frame.remove(), 1000);
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) return resolve();
      win.addEventListener("afterprint", cleanup, { once: true });
      // Дать шрифтам отрисоваться
      setTimeout(() => {
        win.focus();
        win.print();
        void recordReceiptPrint(orderId, options.auto ?? false);
        setTimeout(cleanup, 60_000);
        resolve();
      }, 300);
    };
    document.body.appendChild(frame);
  });
}
