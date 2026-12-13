"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { setAdminLocale } from "@/lib/actions/admin-locale";
import { useAdminLocale } from "./admin-i18n";
import { cn } from "@/lib/utils";
import { useAdminT } from "@/components/admin/admin-i18n";

/** Переключатель языка админки RU / EN */
export function AdminLocaleSwitch() {
  const tt = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-border text-xs font-semibold" role="group" aria-label={tt("Language / Язык")}>
      {(["ru", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          disabled={pending}
          aria-pressed={locale === l}
          onClick={() =>
            startTransition(async () => {
              await setAdminLocale(l);
              router.refresh();
            })
          }
          className={cn("px-2 py-1", locale === l ? "bg-primary text-primary-foreground" : "hover:bg-secondary")}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
