/**
 * Автообновление базы «страна по IP» — DB-IP Lite (бесплатная, CC BY 4.0,
 * https://db-ip.com). DB-IP выпускает новую базу в начале каждого месяца:
 * https://download.db-ip.com/free/dbip-country-lite-ГГГГ-ММ.mmdb.gz (~4 МБ).
 *
 * Файл хранится в data/geoip/ — вне public/, наружу не раздаётся. Сайт сам
 * раз в сутки проверяет, не вышла ли база нового месяца (instrumentation.ts);
 * вручную — scripts/geoip-update.ts. Если скачать не удалось, остаётся
 * прежняя база, а без неё — встроенная из пакета @ip-location-db.
 *
 * Только встроенные модули Node и mmdb-lib — файл можно запускать и вне Next.js.
 */
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { Reader, type Response } from "mmdb-lib";

export const GEOIP_DIR = path.join(process.cwd(), "data", "geoip");
export const GEOIP_FILE = path.join(GEOIP_DIR, "dbip-country-lite.mmdb");
const META_FILE = path.join(GEOIP_DIR, "meta.json");

/** Текущий и прошлый месяц (UTC): база месяца появляется в первые дни месяца */
export function monthsToTry(now: Date = new Date()): string[] {
  const month = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return [month(now), month(prev)];
}

export function dbipUrl(month: string): string {
  return `https://download.db-ip.com/free/dbip-country-lite-${month}.mmdb.gz`;
}

/** Файл — рабочая база стран: открывается и знает, что 8.8.8.8 — США */
export function isValidCountryDb(buffer: Buffer): boolean {
  try {
    const row = new Reader<Response>(buffer).get("8.8.8.8") as { country?: { iso_code?: string }; country_code?: string } | null;
    return (row?.country?.iso_code ?? row?.country_code) === "US";
  } catch {
    return false;
  }
}

async function readMeta(): Promise<{ month?: string }> {
  try {
    return JSON.parse(await readFile(META_FILE, "utf8"));
  } catch {
    return {};
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    return (await stat(file)).size > 0;
  } catch {
    return false;
  }
}

export type GeoipUpdateResult =
  | { status: "updated"; month: string }
  | { status: "current"; month: string }
  | { status: "failed"; error: string };

export async function updateGeoipDb({ force = false, now = new Date() }: { force?: boolean; now?: Date } = {}): Promise<GeoipUpdateResult> {
  const meta = await readMeta();
  const have = (await exists(GEOIP_FILE)) ? meta.month : undefined;
  const [current] = monthsToTry(now);
  if (!force && have === current) return { status: "current", month: current };

  const errors: string[] = [];
  for (const month of monthsToTry(now)) {
    // Прошлый месяц уже стоит, а текущий ещё не вышел — менять нечего
    if (!force && have === month) return { status: "current", month };
    try {
      const response = await fetch(dbipUrl(month), {
        headers: { "User-Agent": "lastoria-site-geoip-update" },
        signal: AbortSignal.timeout(120_000),
      });
      if (response.status === 404) {
        errors.push(`${month}: ещё не опубликована`);
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const db = gunzipSync(Buffer.from(await response.arrayBuffer()));
      if (!isValidCountryDb(db)) throw new Error("файл не похож на базу стран");
      await mkdir(GEOIP_DIR, { recursive: true });
      // Сначала во временный файл, потом замена одним действием — сайт не прочитает недописанный файл
      const tmp = `${GEOIP_FILE}.${process.pid}.tmp`;
      await writeFile(tmp, db);
      await rename(tmp, GEOIP_FILE);
      await writeFile(META_FILE, JSON.stringify({ month, downloadedAt: new Date().toISOString(), source: dbipUrl(month) }, null, 2));
      return { status: "updated", month };
    } catch (error) {
      errors.push(`${month}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { status: "failed", error: errors.join("; ") };
}

let scheduled = false;

/** Проверка раз в сутки (первая — через минуту после запуска сайта) */
export function scheduleGeoipUpdates(): void {
  if (scheduled) return;
  scheduled = true;
  const run = async () => {
    const result = await updateGeoipDb().catch((error) => ({ status: "failed" as const, error: String(error) }));
    if (result.status === "updated") console.log(`[geoip] база стран обновлена: DB-IP Lite ${result.month}`);
    else if (result.status === "failed") console.warn(`[geoip] не удалось обновить базу стран (работает прежняя): ${result.error}`);
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, 24 * 60 * 60 * 1000).unref();
}
