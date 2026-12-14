import "server-only";

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { Reader, type Response } from "mmdb-lib";
import { GEOIP_FILE } from "@/lib/geoip-update";

/**
 * Страна по IP — локальная база DB-IP Lite (CC BY 4.0, https://db-ip.com),
 * без обращений к внешним сервисам. Сам IP нигде не сохраняется.
 *
 * Какая база используется (первая найденная):
 *   1. GEOIP_DB_PATH из .env — своя база в формате MMDB;
 *   2. data/geoip/dbip-country-lite.mmdb — свежая, сайт обновляет её сам раз в
 *      месяц (lib/geoip-update.ts);
 *   3. встроенная из пакета @ip-location-db (июнь 2026) — запасная.
 * Новая база подхватывается без перезапуска: файл проверяется раз в 10 минут.
 */
const PACKAGE_DB = path.join(process.cwd(), "node_modules", "@ip-location-db", "dbip-country-mmdb", "dbip-country.mmdb");
const CHECK_MS = 10 * 60 * 1000;

let reader: Reader<Response> | null = null;
let loaded: { file: string; mtimeMs: number } | null = null;
let checkedAt = 0;

function candidates(): string[] {
  const custom = process.env.GEOIP_DB_PATH?.trim();
  return custom ? [custom] : [GEOIP_FILE, PACKAGE_DB];
}

function getReader() {
  const now = Date.now();
  if (checkedAt && now - checkedAt < CHECK_MS) return reader;
  checkedAt = now;
  for (const file of candidates()) {
    let mtimeMs: number;
    try {
      mtimeMs = statSync(/* turbopackIgnore: true */ file).mtimeMs;
    } catch {
      continue;
    }
    if (loaded?.file === file && loaded.mtimeMs === mtimeMs) return reader;
    try {
      reader = new Reader(readFileSync(/* turbopackIgnore: true */ file));
      loaded = { file, mtimeMs };
      return reader;
    } catch (error) {
      console.error("[geoip] база стран не загружена:", file, error instanceof Error ? error.message : error);
    }
  }
  if (!reader) console.error("[geoip] база стран не найдена");
  return reader;
}

/** Какая база стран сейчас используется — для подписи в аналитике */
export function geoipInfo(): { builtAt: Date | null; fresh: boolean } {
  const db = getReader();
  const epoch = db?.metadata.buildEpoch as Date | number | undefined;
  const builtAt = epoch == null ? null : epoch instanceof Date ? epoch : new Date(Number(epoch) * 1000);
  return { builtAt, fresh: loaded?.file !== PACKAGE_DB };
}

/** Двухбуквенный код страны или null (локальные адреса, нет базы) */
export function countryByIp(ip: string): string | null {
  if (!ip || ip === "unknown") return null;
  const db = getReader();
  if (!db) return null;
  try {
    // Формат DB-IP Lite: { country_code }; формат MaxMind: { country: { iso_code } }
    const row = db.get(ip.replace(/^::ffff:/, "")) as { country_code?: string; country?: { iso_code?: string } } | null;
    const code = row?.country_code ?? row?.country?.iso_code;
    return code && /^[A-Z]{2}$/i.test(code) ? code.toUpperCase() : null;
  } catch {
    return null;
  }
}
