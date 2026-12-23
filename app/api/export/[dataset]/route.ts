import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStaffUser, hasAccess } from "@/lib/auth-guard";
import { audit } from "@/lib/audit";
import { clientIpFrom } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import { encodeCsv, parseEncoding, parseSeparator, toCsv } from "@/lib/export-csv";
import { buildExport, EXPORT_DATASETS, isExportDataset, parseExportPeriod, tableToJson } from "@/lib/export-data";

/**
 * Выгрузка для 1С и других учётных систем:
 *   /api/export/<sales|orders|consumption|movements|stock>?from=YYYY-MM-DD&to=YYYY-MM-DD
 *     &format=csv|json &sep=semicolon|comma|tab &enc=utf8|cp1251 &status=active|completed &wh=<склад>
 * Доступ: администратор/менеджер зала (вход в админку) или автоматически —
 * заголовок «Authorization: Bearer <EXPORT_API_TOKEN>» из .env.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/export/[dataset]">) {
  const { dataset } = await ctx.params;
  if (!isExportDataset(dataset)) return json({ error: "Неизвестный набор данных", datasets: Object.keys(EXPORT_DATASETS) }, 404);

  const viaToken = request.headers.get("authorization")?.startsWith("Bearer ");
  let actor: Awaited<ReturnType<typeof getStaffUser>> = null;
  if (viaToken) {
    // Подбор токена: не больше 20 попыток за 10 минут с одного IP
    if (!rateLimit(`export:${clientIpFrom(request.headers)}`, 20, 10 * 60 * 1000).allowed) return json({ error: "Слишком много запросов" }, 429);
    if (!tokenValid(request.headers.get("authorization")!.slice(7).trim())) return json({ error: "Неверный токен" }, 401);
  } else {
    actor = await getStaffUser();
    if (!actor || !hasAccess(actor, "export")) return json({ error: "Нужен вход сотрудника с доступом к разделу «Выгрузка в 1С»" }, 401);
  }

  const params = request.nextUrl.searchParams;
  const period = parseExportPeriod(params.get("from"), params.get("to"));
  if (!period) return json({ error: "Период: from и to в формате YYYY-MM-DD, не больше 366 дней" }, 400);
  const status = params.get("status") === "completed" ? "completed" : "active";
  // ?wh=<id склада> — только этот склад и заказы его заведений
  const wh = params.get("wh")?.trim() || null;
  if (wh && !(await prisma.warehouse.findUnique({ where: { id: wh }, select: { id: true } }))) return json({ error: "Склад не найден" }, 404);
  const table = await buildExport(dataset, { ...period, status, warehouseId: wh });

  const fromText = params.get("from") || period.from.toISOString().slice(0, 10);
  const toText = params.get("to") || new Date(period.to.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (actor) {
    await audit(actor, {
      section: "export",
      action: "download",
      summary: `Выгрузка «${EXPORT_DATASETS[dataset]}» за ${fromText} — ${toText}: строк ${table.rows.length}`,
    });
  }

  const name = dataset === "stock" ? `lastoria-${dataset}-${toText}` : `lastoria-${dataset}-${fromText}_${toText}`;
  if (params.get("format") === "json") {
    return new Response(JSON.stringify({ dataset, from: fromText, to: toText, status, rows: tableToJson(table) }), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const encoding = parseEncoding(params.get("enc"));
  const body = encodeCsv(toCsv(table.header, table.rows, parseSeparator(params.get("sep"))), encoding);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": `text/csv; charset=${encoding === "cp1251" ? "windows-1251" : "utf-8"}`,
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

function tokenValid(given: string): boolean {
  const expected = process.env.EXPORT_API_TOKEN?.trim() ?? "";
  // Короткий токен легко подобрать — выгрузка по токену выключена
  if (expected.length < 24 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
