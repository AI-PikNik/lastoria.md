/**
 * Обновить базу «страна по IP» вручную: npx tsx scripts/geoip-update.ts [--force]
 * Обычно не нужно — сайт проверяет обновление сам раз в сутки. Запускается и
 * в scripts/aapanel-update.sh. Ошибка сети не прерывает обновление сайта.
 */
import { GEOIP_FILE, updateGeoipDb } from "../lib/geoip-update";

async function main() {
  const result = await updateGeoipDb({ force: process.argv.includes("--force") });
  if (result.status === "updated") console.log(`База стран обновлена: DB-IP Lite ${result.month} → ${GEOIP_FILE}`);
  else if (result.status === "current") console.log(`База стран актуальна: DB-IP Lite ${result.month}`);
  else console.log(`База стран не обновлена (работает прежняя): ${result.error}`);
}

void main();
