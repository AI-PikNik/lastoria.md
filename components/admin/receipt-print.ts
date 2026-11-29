"use client";

import { recordReceiptPrint } from "@/lib/actions/receipt";

const AUTOPRINT_KEY = "lastoria:autoprint";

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
 * Печать служебного чека без ухода со страницы: чек грузится в скрытый
 * iframe и печатается из него. В Chrome/Edge с ключом --kiosk-printing —
 * без окна печати (см. README).
 */
export function printReceipt(orderId: string, options: { auto?: boolean } = {}): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.src = `/admin/receipt/${orderId}?embed=1`;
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
