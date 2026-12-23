"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useAdminT } from "@/components/admin/admin-i18n";

const DATASETS: [string, string, string][] = [
  ["sales", "Продажи по товарам", "сколько каждого товара продано и на какую сумму, скидки отдельно"],
  ["orders", "Заказы построчно", "каждая позиция заказа — строка; доставка — строка «Доставка» с кодом DELIVERY"],
  ["consumption", "Расход ингредиентов", "списано со склада по рецептам за проданные заказы + ручные списания"],
  ["movements", "Движения склада", "приходы (с поставщиком), списания, инвентаризации, расход и возвраты по заказам"],
  ["stock", "Остатки склада", "текущие остатки на момент выгрузки (период не нужен)"],
];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      {label}
      {children}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Форма выгрузки: собирает адрес /api/export/… и скачивает файл */
export function ExportForm({ defaultFrom, defaultTo, warehouses = [] }: { defaultFrom: string; defaultTo: string; warehouses?: { id: string; name: string }[] }) {
  const tt = useAdminT();
  const [dataset, setDataset] = React.useState("sales");
  const [from, setFrom] = React.useState(defaultFrom);
  const [to, setTo] = React.useState(defaultTo);
  const [status, setStatus] = React.useState("active");
  const [sep, setSep] = React.useState("semicolon");
  const [enc, setEnc] = React.useState("utf8");
  const [format, setFormat] = React.useState("csv");
  const [wh, setWh] = React.useState("");

  const query = new URLSearchParams({ from, to, status, format, ...(format === "csv" ? { sep, enc } : {}), ...(wh ? { wh } : {}) });
  const url = `/api/export/${dataset}?${query}`;
  const info = DATASETS.find((d) => d[0] === dataset);

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <Field label={tt("Что выгрузить")} hint={tt(info?.[2])}>
        <NativeSelect value={dataset} onChange={(e) => setDataset(e.target.value)}>
          {DATASETS.map(([value, label]) => (
            <option key={value} value={value}>
              {tt(label)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {dataset !== "stock" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tt("С (включительно)")}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
          </Field>
          <Field label={tt("По (включительно)")}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
          </Field>
        </div>
      )}
      {(dataset === "sales" || dataset === "orders") && (
        <Field label={tt("Какие заказы")} hint={tt("Даты — по времени Кишинёва, по моменту оформления заказа")}>
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">{tt("Все, кроме отменённых")}</option>
            <option value="completed">{tt("Только выполненные")}</option>
          </NativeSelect>
        </Field>
      )}
      {warehouses.length > 1 && (
        <Field
          label={tt("Склад")}
          hint={tt("Продажи и заказы — заказы заведений этого склада; расход, движения и остатки — этого склада. В файле есть колонка «Склад» / «Заведение».")}
        >
          <NativeSelect value={wh} onChange={(e) => setWh(e.target.value)}>
            <option value="">{tt("Все склады")}</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tt("Формат")}>
          <NativeSelect value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="csv">{tt("CSV (Excel, 1С)")}</option>
            <option value="json">{tt("JSON (ERP, CRM, интеграции)")}</option>
          </NativeSelect>
        </Field>
        {format === "csv" && (
          <>
            <Field label={tt("Разделитель")} hint={tt("«;» и десятичная запятая — для Excel и 1С на русском/румынском")}>
              <NativeSelect value={sep} onChange={(e) => setSep(e.target.value)}>
                <option value="semicolon">{tt("Точка с запятой ; (дробные через запятую)")}</option>
                <option value="comma">{tt("Запятая , (дробные через точку)")}</option>
                <option value="tab">{tt("Табуляция")}</option>
              </NativeSelect>
            </Field>
            <Field label={tt("Кодировка")} hint={tt("Windows-1251 — для старых версий 1С; румынские буквы станут без диакритики")}>
              <NativeSelect value={enc} onChange={(e) => setEnc(e.target.value)}>
                <option value="utf8">UTF-8</option>
                <option value="cp1251">Windows-1251</option>
              </NativeSelect>
            </Field>
          </>
        )}
      </div>
      <Button asChild>
        {/* Файл отдаёт /api/export — обычная ссылка на скачивание */}
        <a href={url} download>
          <Download /> {tt("Скачать")}
        </a>
      </Button>
    </div>
  );
}
