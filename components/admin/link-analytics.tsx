import Link from "next/link";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { geoipInfo } from "@/lib/geoip";
import { countryName, DEVICE_LABELS, OS_LABELS, PLATFORM_LABELS } from "@/lib/link-visit";
import type { Breakdown, LinkAnalytics } from "@/lib/link-visits";
import { cn } from "@/lib/utils";
import { getAdminT } from "@/lib/admin-i18n/server";
import type { ReactNode } from "react";
import { CountryFlag } from "@/components/admin/country-flag";

const PERIODS = [
  ["1", "Сегодня"],
  ["7", "7 дней"],
  ["30", "30 дней"],
  ["90", "90 дней"],
  ["all", "Всё время"],
] as const;

function pct(part: number, total: number): string {
  return total > 0 ? `${Math.round((part / total) * 1000) / 10} %` : "—";
}

async function BreakdownTable({ title, rows, total, label }: { title: string; rows: Breakdown[]; total: number; label: (key: string) => ReactNode }) {
  const tt = await getAdminT();
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tt("Переходов пока нет")}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-normal" />
              <th className="py-1 text-right font-normal">{tt("Переходы")}</th>
              <th className="py-1 text-right font-normal">{tt("Заказы")}</th>
              <th className="py-1 text-right font-normal">{tt("Конверсия")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-border">
                <td className="py-1.5">
                  <span className="block">{label(row.key)}</span>
                  <span className="block h-1.5 rounded-full bg-primary/60" style={{ width: `${Math.max((row.visits / Math.max(total, 1)) * 100, 2)}%` }} />
                </td>
                <td className="py-1.5 text-right tabular-nums">{row.visits}</td>
                <td className="py-1.5 text-right tabular-nums">{row.orders}</td>
                <td className="py-1.5 text-right tabular-nums">{pct(row.orders, row.visits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Аналитика уникальных переходов по ссылке: площадки, страны, устройства, заказы */
export async function LinkAnalyticsView({ data, period, basePath }: { data: LinkAnalytics; period: string; basePath: string }) {
  const tt = await getAdminT();
  const geo = geoipInfo();
  const tiles: [string, string, string?][] = [
    ["Уникальные переходы", String(data.visits), "один человек до покупки — один переход"],
    ["Повторные открытия", String(data.repeatClicks), "тот же человек открыл ссылку снова"],
    ["Заказы", String(data.orders), "переходы, закрытые покупкой"],
    ["Конверсия", pct(data.orders, data.visits)],
    ["Выручка", formatMoney(data.revenue, "admin")],
    ["Открытий погашенной ссылки", String(data.reused), "ссылку после заказа переслали или открыли снова — акция по ней не действует"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold">{tt("Аналитика переходов")}</h2>
        <nav className="flex flex-wrap gap-1.5" aria-label={tt("Период")}>
          {PERIODS.map(([value, label]) => (
            <Link
              key={value}
              href={`${basePath}?period=${value}`}
              scroll={false}
              className={cn(
                "rounded-full border-2 px-3 py-1 text-sm",
                period === value ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card hover:border-primary"
              )}
            >
              {tt(label)}
            </Link>
          ))}
        </nav>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3" title={tt(hint)}>
            <dd className="text-2xl font-bold tabular-nums">{value}</dd>
            <dt className="text-xs text-muted-foreground">{tt(label)}</dt>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <BreakdownTable title={tt("Площадка")} rows={data.byPlatform} total={data.visits} label={(k) => tt(PLATFORM_LABELS[k] ?? k)} />
        <BreakdownTable title={tt("Страна")} rows={data.byCountry} total={data.visits} label={(k) => (
            <span className="inline-flex items-center gap-1.5">
              <CountryFlag code={k} /> {countryName(k || null)}
            </span>
          )} />
        <BreakdownTable title={tt("Устройство")} rows={data.byDevice} total={data.visits} label={(k) => tt(DEVICE_LABELS[k] ?? k)} />
        <BreakdownTable title={tt("Система")} rows={data.byOs} total={data.visits} label={(k) => tt(OS_LABELS[k] ?? k)} />
      </div>

      <section className="rounded-xl border border-border bg-card">
        <h3 className="border-b border-border px-4 py-2 font-semibold">{tt("Последние переходы")}</h3>
        {data.recent.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">{tt("Переходов за период нет")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-normal">{tt("Когда")}</th>
                  <th className="px-2 py-2 font-normal">{tt("Площадка")}</th>
                  <th className="px-2 py-2 font-normal">{tt("Страна")}</th>
                  <th className="px-2 py-2 font-normal">{tt("Устройство")}</th>
                  <th className="px-2 py-2 text-right font-normal">{tt("Открытий")}</th>
                  <th className="px-4 py-2 font-normal">{tt("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((v) => (
                  <tr key={v.id} className="border-t border-border">
                    <td className="px-4 py-2 tabular-nums">{formatDateTime(v.createdAt)}</td>
                    <td className="px-2 py-2">{tt(PLATFORM_LABELS[v.platform] ?? v.platform)}</td>
                    <td className="px-2 py-2">
                      <span className="inline-flex items-center gap-1.5">
                        <CountryFlag code={v.country} /> {countryName(v.country)}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      {tt(DEVICE_LABELS[v.device] ?? v.device)}, {tt(OS_LABELS[v.os] ?? v.os)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {v.clicks}
                      {v.reusedClicks > 0 && <span className="text-destructive" title={tt("Открытий после заказа")}> +{v.reusedClicks}</span>}
                    </td>
                    <td className="px-4 py-2">
                      {v.order ? (
                        <Link href={`/admin/orders/${v.order.id}`} className="text-success hover:underline">
                          {tt("Заказ на")}{" "}{formatMoney(v.order.total, "admin")}
                        </Link>
                      ) : v.status === "CONVERTED" ? (
                        <span className="text-muted-foreground">{tt("заказ отменён")}</span>
                      ) : (
                        <span className="text-muted-foreground">{tt("без покупки")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        {tt("Уникальный переход — от первого открытия ссылки до покупки: повторные открытия тем же человеком (тот же ID клика площадки или тот же браузер) считаются в «Повторные открытия». После заказа переход закрывается. Площадка — по встроенному браузеру приложения (Instagram, Facebook, TikTok), ID клика (fbclid, gclid, ttclid), сайту-источнику или метке ссылки. Страна — по IP (сам IP не сохраняется),")}{" "}
        <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer" className="underline">
          IP Geolocation by DB-IP
        </a>
        {geo.builtAt && ` · ${tt("база от {0}", { 0: formatDate(geo.builtAt) })}`}.
      </p>
    </div>
  );
}
