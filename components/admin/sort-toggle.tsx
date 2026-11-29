"use client";

import { useRouter } from "next/navigation";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";

export type SortOrder = "old" | "new";

/** Порядок заказов в колонке дашборда; запоминается в этом браузере (cookie) */
export function SortToggle({ cookie, value }: { cookie: string; value: SortOrder }) {
  const router = useRouter();
  const next: SortOrder = value === "old" ? "new" : "old";
  return (
    <button
      type="button"
      onClick={() => {
        document.cookie = `${cookie}=${next}; path=/admin; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
      className="inline-flex h-8 items-center gap-1 rounded-md border-2 border-border-strong bg-card px-2 text-xs font-semibold hover:border-primary"
      title="Поменять порядок"
    >
      {value === "old" ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}
      {value === "old" ? "Сначала старые" : "Сначала новые"}
    </button>
  );
}
