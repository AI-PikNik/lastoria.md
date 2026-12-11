import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { Reader, type Response } from "mmdb-lib";

/**
 * Страна по IP — локальная база DB-IP Lite (CC BY 4.0, https://db-ip.com),
 * без обращений к внешним сервисам. Сам IP нигде не сохраняется.
 * Свою, более свежую базу в формате MMDB можно указать в GEOIP_DB_PATH.
 */
let reader: Reader<Response> | null | undefined;

function getReader() {
  if (reader !== undefined) return reader;
  const file =
    process.env.GEOIP_DB_PATH?.trim() ||
    path.join(process.cwd(), "node_modules", "@ip-location-db", "dbip-country-mmdb", "dbip-country.mmdb");
  try {
    reader = new Reader(readFileSync(/* turbopackIgnore: true */ file));
  } catch (error) {
    console.error("[geoip] база стран не загружена:", file, error instanceof Error ? error.message : error);
    reader = null;
  }
  return reader;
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
