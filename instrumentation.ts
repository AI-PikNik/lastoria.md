/**
 * Выполняется один раз при запуске сервера сайта (Next.js instrumentation).
 * Здесь — автообновление базы «страна по IP» (lib/geoip-update.ts).
 * Выключить: GEOIP_AUTO_UPDATE=off в .env (или своя база в GEOIP_DB_PATH).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.GEOIP_AUTO_UPDATE === "off" || process.env.GEOIP_DB_PATH?.trim()) return;
  const { scheduleGeoipUpdates } = await import("./lib/geoip-update");
  scheduleGeoipUpdates();
}
