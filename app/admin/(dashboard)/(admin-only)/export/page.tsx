import { requireModule } from "@/lib/auth-guard";
import { ExportForm } from "@/components/admin/export-form";
import { getSiteUrl } from "@/lib/site-url";
import { getAdminT } from "@/lib/admin-i18n/server";
import { getWarehouses } from "@/lib/warehouses";

export const metadata = { title: "Выгрузка в 1С" };

export default async function ExportPage() {
  await requireModule("export");
  const tt = await getAdminT();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau" }).format(new Date());
  const tokenReady = (process.env.EXPORT_API_TOKEN?.trim().length ?? 0) >= 24;
  const site = getSiteUrl();
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Выгрузка в 1С и учётные системы")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {tt("Продажи, расход ингредиентов по рецептам и движения склада — файлом для 1С, Excel, ERP и CRM. Коды номенклатуры: у товаров — «Артикул / код в 1С», у позиций склада — «Код в 1С». Заполните их так же, как в учётной системе, — по ним она сопоставит строки со своими справочниками.")}
        </p>
      </div>

      <ExportForm defaultFrom={`${today.slice(0, 8)}01`} defaultTo={today} warehouses={(await getWarehouses()).map((w) => ({ id: w.id, name: w.name }))} />

      <section className="space-y-2 rounded-xl border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">{tt("Автоматическая загрузка (обмен по расписанию)")}</h2>
        <p>
          {tt("Учётная система может сама забирать данные по адресу, например каждую ночь. Нужен токен — переменная")}{" "}
          <code>EXPORT_API_TOKEN</code> {tt("в")}{" "}<code>.env</code> {tt("(не короче 24 символов), затем Restart.")}{" "}
          {tokenReady ? <b className="text-success">{tt("Токен задан — обмен включён.")}</b> : <b className="text-destructive">{tt("Токен не задан — обмен выключен.")}</b>}
        </p>
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">
{`GET ${site}/api/export/sales?from=2026-12-01&to=2026-12-31&format=json
Authorization: Bearer <EXPORT_API_TOKEN>`}
        </pre>
        <p className="text-muted-foreground">
          {tt("Наборы:")}{" "}<code>sales</code>, <code>orders</code>, <code>consumption</code>, <code>movements</code>,{" "}
          <code>stock</code>{tt(". Параметры:")}{" "}<code>format=csv|json</code>, <code>status=active|completed</code>,{" "}
          <code>sep=semicolon|comma|tab</code>, <code>enc=utf8|cp1251</code>, <code>wh=…</code>{tt(" (склад)")}{tt(". В JSON ключи латиницей и не меняются между версиями — на них настраивается обработка в 1С (HTTP-запрос + чтение JSON).")}
        </p>
      </section>
    </div>
  );
}
