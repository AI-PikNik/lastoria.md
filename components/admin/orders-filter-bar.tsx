"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CATEGORY_KIND_LABELS } from "@/lib/constants";
import { useAdminT } from "@/components/admin/admin-i18n";

interface Category {
  id: string;
  name: string;
}
interface Promo {
  id: string;
  name: string;
}

const ALL = "__all__";

export function OrdersFilterBar({
  categories,
  promos,
  locations = [],
}: {
  categories: Category[];
  promos: Promo[];
  /** Заведения — фильтр виден, если их больше одного */
  locations?: { id: string; name: string }[];
}) {
  const tt = useAdminT();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [q, setQ] = React.useState(searchParams.get("q") ?? "");
  const [dateFrom, setDateFrom] = React.useState(searchParams.get("dateFrom") ?? "");
  const [dateTo, setDateTo] = React.useState(searchParams.get("dateTo") ?? "");
  const [fulfillment, setFulfillment] = React.useState(searchParams.get("fulfillment") ?? ALL);
  const [productType, setProductType] = React.useState(searchParams.get("productType") ?? ALL);
  const [categoryId, setCategoryId] = React.useState(searchParams.get("categoryId") ?? ALL);
  const [promoId, setPromoId] = React.useState(searchParams.get("promoId") ?? ALL);
  const [locationId, setLocationId] = React.useState(searchParams.get("locationId") ?? ALL);

  const apply = () => {
    const params = new URLSearchParams(searchParams.toString());
    const set = (key: string, value: string) => {
      if (value && value !== ALL) params.set(key, value);
      else params.delete(key);
    };
    set("q", q);
    set("dateFrom", dateFrom);
    set("dateTo", dateTo);
    set("fulfillment", fulfillment);
    set("productType", productType);
    set("categoryId", categoryId);
    set("promoId", promoId);
    set("locationId", locationId);
    router.push(`${pathname}?${params.toString()}`);
  };

  const reset = () => {
    setQ("");
    setDateFrom("");
    setDateTo("");
    setFulfillment(ALL);
    setProductType(ALL);
    setCategoryId(ALL);
    setPromoId(ALL);
    setLocationId(ALL);
    const params = new URLSearchParams(searchParams.toString());
    ["q", "dateFrom", "dateTo", "fulfillment", "productType", "categoryId", "promoId", "locationId"].forEach(
      (k) => params.delete(k)
    );
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <div role="search" className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-4 lg:grid-cols-7">
      <Input
        placeholder={tt("Поиск: имя, телефон, №")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="col-span-2"
      />
      <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label={tt("Дата с")} />
      <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label={tt("Дата по")} />

      <Select value={fulfillment} onValueChange={setFulfillment}>
        <SelectTrigger aria-label={tt("Получение")}><SelectValue placeholder={tt("Получение")} /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{tt("Доставка/самовывоз")}</SelectItem>
          <SelectItem value="DELIVERY">{tt("Доставка")}</SelectItem>
          <SelectItem value="PICKUP">{tt("Самовывоз")}</SelectItem>
        </SelectContent>
      </Select>

      <Select value={productType} onValueChange={setProductType}>
        <SelectTrigger aria-label={tt("Тип группы")}><SelectValue placeholder={tt("Тип группы")} /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{tt("Все типы групп")}</SelectItem>
          {Object.entries(CATEGORY_KIND_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>{tt(label)}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={categoryId} onValueChange={setCategoryId}>
        <SelectTrigger aria-label={tt("Группа")}><SelectValue placeholder={tt("Группа")} /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{tt("Все группы")}</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={promoId} onValueChange={setPromoId}>
        <SelectTrigger aria-label={tt("Промо")}><SelectValue placeholder={tt("Промо")} /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{tt("Любое промо")}</SelectItem>
          {promos.map((p) => (
            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {locations.length > 0 && (
        <Select value={locationId} onValueChange={setLocationId}>
          <SelectTrigger aria-label={tt("Заведение")}><SelectValue placeholder={tt("Заведение")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{tt("Все заведения")}</SelectItem>
            {locations.map((l) => (
              <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <div className="col-span-2 flex gap-2 lg:col-span-7">
        <Button size="sm" onClick={apply}>{tt("Применить фильтры")}</Button>
        <Button size="sm" variant="outline" onClick={reset}>{tt("Сбросить")}</Button>
      </div>
    </div>
  );
}
