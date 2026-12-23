"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pin, PinOff } from "lucide-react";
import { reorderShowcase, setShowcasePinned } from "@/lib/actions/promos";
import { SortableList } from "@/components/admin/sortable-list";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAdminT } from "@/components/admin/admin-i18n";

export interface ShowcaseOrderItem {
  id: string;
  name: string;
  pinned: boolean;
  until: string;
}

/**
 * Порядок действующих акций на странице «Акции»: перетаскиванием или ↑/↓,
 * «Закрепить» поднимает акцию над остальными. Завершённые акции сюда не попадают.
 */
export function ShowcaseOrder({ items }: { items: ShowcaseOrderItem[] }) {
  const tt = useAdminT();
  const router = useRouter();
  const [list, setList] = React.useState(items);
  React.useEffect(() => {
    queueMicrotask(() => setList(items));
  }, [items]);

  const pinned = list.filter((i) => i.pinned);
  const rest = list.filter((i) => !i.pinned);

  const save = async (next: ShowcaseOrderItem[]) => {
    setList(next);
    const result = await reorderShowcase(next.map((i) => i.id));
    if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
    router.refresh();
  };

  const togglePin = async (item: ShowcaseOrderItem) => {
    const result = await setShowcasePinned(item.id, !item.pinned);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Ошибка"));
      return;
    }
    // Закреплённая встаёт последней среди закреплённых, откреплённая — первой среди остальных
    const updated = { ...item, pinned: !item.pinned };
    const others = list.filter((i) => i.id !== item.id);
    const next = [...others.filter((i) => i.pinned), updated, ...others.filter((i) => !i.pinned)];
    await save(next);
  };

  const row = (item: ShowcaseOrderItem, index: number, offset: number) => (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{index + 1 + offset}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.name}</span>
      {item.pinned && (
        <Badge variant="secondary" className="gap-1">
          <Pin className="size-3" /> {tt("закреплена")}
        </Badge>
      )}
      <span className="hidden text-xs text-muted-foreground sm:inline">{tt("до {0}", { 0: item.until })}</span>
      <Button type="button" variant="ghost" size="sm" onClick={() => togglePin(item)} title={item.pinned ? tt("Открепить") : tt("Закрепить наверху")}>
        {item.pinned ? <PinOff /> : <Pin />}
        <span className="hidden md:inline">{item.pinned ? tt("Открепить") : tt("Закрепить")}</span>
      </Button>
    </div>
  );

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="showcase-order">
      <div>
        <h2 id="showcase-order" className="font-semibold">{tt("Порядок на странице «Акции»")}</h2>
        <p className="text-xs text-muted-foreground">
          {tt("Действующие акции с «Показывать на сайте» — сверху вниз, как на сайте. Перетащите строку или используйте ↑/↓. «Закрепить» ставит акцию над незакреплёнными. Завершённые акции (срок или места кончились) уходят в блок «Завершённые акции» и наверху не остаются.")}
        </p>
      </div>
      {pinned.length > 0 && (
        <SortableList
          className="rounded-md border border-primary/30"
          items={pinned}
          onReorder={(ids) => save([...ids.map((id) => pinned.find((i) => i.id === id)!), ...rest])}
          renderItem={(item, index) => row(item, index, 0)}
        />
      )}
      {rest.length > 0 && (
        <SortableList
          className="rounded-md border border-border"
          items={rest}
          onReorder={(ids) => save([...pinned, ...ids.map((id) => rest.find((i) => i.id === id)!)])}
          renderItem={(item, index) => row(item, index, pinned.length)}
        />
      )}
    </section>
  );
}
