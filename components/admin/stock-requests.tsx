"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Undo2, X } from "lucide-react";
import { approveStockRequest, cancelStockRequest, rejectStockRequest, saveStockApprovalTypes } from "@/lib/actions/stock";
import { formatQty, UNIT_LABELS, type ManualStockOp, type StockUnitCode } from "@/lib/stock-calc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminT } from "@/components/admin/admin-i18n";
import type { AdminT } from "@/lib/admin-i18n/core";

export interface StockRequestRow {
  id: string;
  itemName: string;
  unit: StockUnitCode;
  type: ManualStockOp | "UNIT_CHANGE";
  amount: number;
  /** Смена единицы: была → станет, множитель */
  oldUnit?: StockUnitCode | null;
  newUnit?: StockUnitCode | null;
  unitFactor?: number | null;
  quantityAtRequest: number;
  /** Остаток сейчас — для инвентаризации видно, как изменится */
  quantityNow: number;
  comment: string | null;
  supplier: string | null;
  requestedById: string | null;
  requestedByName: string;
  createdAt: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}

export const OP_LABELS: Record<ManualStockOp, string> = { RECEIPT: "Приход", WRITE_OFF: "Списание", INVENTORY: "Инвентаризация" };

function when(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Chisinau", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

const REQUEST_LABELS: Record<StockRequestRow["type"], string> = { ...OP_LABELS, UNIT_CHANGE: "Смена единицы" };

function describe(r: StockRequestRow, tt: AdminT) {
  if (r.type === "UNIT_CHANGE") {
    const from = r.oldUnit ? tt(UNIT_LABELS[r.oldUnit]) : "?";
    const to = r.newUnit ? tt(UNIT_LABELS[r.newUnit]) : "?";
    const factor = r.unitFactor ?? 1;
    return factor === 1
      ? tt("{0} → {1}, числа без изменений", { 0: from, 1: to })
      : tt("{0} → {1}, количества ×{2}", { 0: from, 1: to, 2: new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 6 }).format(factor) });
  }
  // Рассмотренная заявка: остаток уже другой — показываем, что просили и сколько было тогда
  if (r.status !== "PENDING") {
    const what = r.type === "RECEIPT" ? `+${formatQty(r.amount, r.unit, tt)}` : r.type === "WRITE_OFF" ? `−${formatQty(r.amount, r.unit, tt)}` : tt("факт {0}", { 0: formatQty(r.amount, r.unit, tt) });
    return tt("{0} (на момент заявки было {1})", { 0: what, 1: formatQty(r.quantityAtRequest, r.unit, tt) });
  }
  if (r.type === "RECEIPT") return tt("+{0} → станет {1}", { 0: formatQty(r.amount, r.unit, tt), 1: formatQty(r.quantityNow + r.amount, r.unit, tt) });
  if (r.type === "WRITE_OFF") return tt("−{0} → станет {1}", { 0: formatQty(r.amount, r.unit, tt), 1: formatQty(r.quantityNow - r.amount, r.unit, tt) });
  const delta = r.amount - r.quantityNow;
  return tt("факт {0} (сейчас {1}, {2})", {
    0: formatQty(r.amount, r.unit, tt),
    1: formatQty(r.quantityNow, r.unit, tt),
    2: `${delta >= 0 ? "+" : "−"}${formatQty(Math.abs(delta), r.unit, tt)}`,
  });
}

/** Заявки на подтверждение: ответственный подтверждает или отклоняет, автор может отозвать */
export function StockRequests({
  requests,
  currentUserId,
  isResponsible,
  compact = false,
}: {
  requests: StockRequestRow[];
  currentUserId: string;
  isResponsible: boolean;
  /** Над остатками — только ожидающие, без истории */
  compact?: boolean;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [rejecting, setRejecting] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState("");
  const pending = requests.filter((r) => r.status === "PENDING");
  const shown = compact ? pending : requests;
  if (compact && pending.length === 0) return null;

  const run = async (id: string, action: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
    setBusy(id);
    const result = await action();
    setBusy(null);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Ошибка"));
      return;
    }
    toast.success(tt(success));
    setRejecting(null);
    setReason("");
    router.refresh();
  };

  return (
    <section className={compact ? "rounded-xl border-2 border-primary/40 bg-card" : "rounded-xl border border-border bg-card"}>
      <h2 className="border-b border-border px-4 py-2 font-semibold">
        {compact ? tt("Ждут подтверждения: {0}", { 0: pending.length }) : tt("Заявки")}
        {compact && !isResponsible && <span className="ml-2 text-xs font-normal text-muted-foreground">{tt("подтверждает ответственный за склад")}</span>}
      </h2>
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">{tt("Заявок нет")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="min-w-56 flex-1 space-y-0.5 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant={r.type === "RECEIPT" ? "success" : r.type === "WRITE_OFF" ? "destructive" : "secondary"}>{tt(REQUEST_LABELS[r.type])}</Badge>
                  <b>{r.itemName}</b>
                  <span className="tabular-nums">{describe(r, tt)}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {r.requestedByName} · {when(r.createdAt)}
                  {r.supplier && tt(" · поставщик: {0}", { 0: r.supplier })}
                  {r.comment && ` · ${r.comment}`}
                </p>
                {r.status !== "PENDING" && (
                  <p className={r.status === "APPROVED" ? "text-xs text-success" : "text-xs text-destructive"}>
                    {r.status === "APPROVED" ? tt("Подтверждено") : tt("Отклонено")}: {r.decidedByName}
                    {r.decidedAt && `, ${when(r.decidedAt)}`}
                    {r.decisionNote && ` — ${r.decisionNote}`}
                  </p>
                )}
              </div>
              {r.status === "PENDING" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {isResponsible && rejecting !== r.id && (
                    <>
                      <Button size="sm" variant="success" disabled={busy === r.id} onClick={() => run(r.id, () => approveStockRequest(r.id), "Заявка подтверждена — остаток изменён")}>
                        {busy === r.id ? <Loader2 className="animate-spin" /> : <Check />} {tt("Подтвердить")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => setRejecting(r.id)}>
                        <X /> {tt("Отклонить")}
                      </Button>
                    </>
                  )}
                  {isResponsible && rejecting === r.id && (
                    <form
                      className="flex flex-wrap items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run(r.id, () => rejectStockRequest(r.id, reason), "Заявка отклонена");
                      }}
                    >
                      <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tt("Причина отказа")} className="h-9 w-52" maxLength={300} aria-label={tt("Причина отказа")} />
                      <Button size="sm" type="submit" variant="danger" disabled={busy === r.id || reason.trim().length < 2}>
                        {tt("Отклонить")}
                      </Button>
                      <Button size="sm" type="button" variant="ghost" onClick={() => setRejecting(null)}>
                        {tt("Отмена")}
                      </Button>
                    </form>
                  )}
                  {!isResponsible && r.requestedById === currentUserId && (
                    <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => run(r.id, () => cancelStockRequest(r.id), "Заявка отозвана")}>
                      <Undo2 /> {tt("Отозвать")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Какие операции требуют подтверждения (меняет только администратор) */
export function ApprovalSettings({
  types,
  responsibleNames,
  canEdit,
}: {
  types: ManualStockOp[];
  responsibleNames: string[];
  canEdit: boolean;
}) {
  const tt = useAdminT();
  const router = useRouter();
  const [value, setValue] = React.useState<ManualStockOp[]>(types);
  const [pending, setPending] = React.useState(false);
  const toggle = (op: ManualStockOp) => setValue((v) => (v.includes(op) ? v.filter((x) => x !== op) : [...v, op]));
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tt("Правила учёта")}</h2>
      <p>
        {tt("Ответственный за склад:")}{" "}
        {responsibleNames.length ? <b>{responsibleNames.join(", ")}</b> : <span className="text-destructive">{tt("не назначен — все операции проводятся сразу")}</span>}
        <span className="block text-xs text-muted-foreground">{tt("Назначает администратор: «Сотрудники» → переключатель «Склад».")}</span>
      </p>
      <fieldset className="space-y-1.5" disabled={!canEdit}>
        <legend className="mb-1 font-medium">{tt("От остальных сотрудников требуют подтверждения:")}</legend>
        {(Object.keys(OP_LABELS) as ManualStockOp[]).map((op) => (
          <label key={op} className="flex items-center gap-2">
            <input type="checkbox" checked={value.includes(op)} onChange={() => toggle(op)} className="size-4 accent-[var(--color-primary)]" />
            {tt(OP_LABELS[op])}
          </label>
        ))}
      </fieldset>
      {canEdit ? (
        <Button
          size="sm"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            const result = await saveStockApprovalTypes(value);
            setPending(false);
            if (!result.ok) toast.error(tt(result.error ?? "Ошибка"));
            else {
              toast.success(tt("Правила сохранены"));
              router.refresh();
            }
          }}
        >
          {pending && <Loader2 className="animate-spin" />} {tt("Сохранить")}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">{tt("Правила меняет администратор.")}</p>
      )}
    </section>
  );
}
