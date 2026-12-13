"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";

/** Промокод акции с кнопкой «Скопировать» */
/** Подписи приходят с сервера — словарь «Акций» не грузится в браузер на каждой странице */
export function PromoCodeCopy({ code, copyLabel, copiedLabel }: { code: string; copyLabel: string; copiedLabel: string }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // буфер недоступен (старый браузер) — код и так виден
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <code className="rounded-md border border-dashed border-primary/60 bg-background px-2.5 py-1 font-mono text-base font-bold tracking-wider text-primary">
        {code}
      </code>
      <button
        type="button"
        onClick={copy}
        className="inline-flex h-11 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-foreground/80 hover:text-primary"
        aria-live="polite"
      >
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        {copied ? copiedLabel : copyLabel}
      </button>
    </span>
  );
}
