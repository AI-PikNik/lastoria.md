import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";
import { pickLocalized } from "@/lib/i18n/translate";
import { manifestIcons } from "@/lib/favicon";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSettings();
  return {
    name: `${settings.restaurantName} — Pizzeria tradizionale italiana`,
    short_name: settings.restaurantName,
    description: pickLocalized(settings.seoDescriptions, "ro") || "Pizzeria La Storia, Chișinău",
    start_url: "/",
    display: "standalone",
    lang: "ro",
    background_color: "#f6ebd8",
    theme_color: "#7a1f1f",
    // Нарезка из «Иконки сайта» (Настройки → Бренд): Chrome ждёт PNG 192 и 512
    icons: manifestIcons({ main: settings.faviconUrl, small: settings.faviconSmallUrl }),
  };
}
