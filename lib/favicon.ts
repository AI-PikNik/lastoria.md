import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";

/**
 * Иконки сайта из одного загруженного файла: favicon.ico (16/32/48), PNG
 * 16/32/48 для вкладки, 180 для iPhone, 192/512 для Android и манифеста.
 * Маленькие размеры (16–48) берутся из «упрощённой иконки вкладки», если она
 * загружена: полный логотип в 16 px не читается.
 */
export const ICON_NAMES = ["icon-16.png", "icon-32.png", "icon-48.png", "apple-180.png", "icon-192.png", "icon-512.png"] as const;
export type IconName = (typeof ICON_NAMES)[number];

const SIZES: Record<IconName, number> = {
  "icon-16.png": 16,
  "icon-32.png": 32,
  "icon-48.png": 48,
  "apple-180.png": 180,
  "icon-192.png": 192,
  "icon-512.png": 512,
};
/** iPhone не поддерживает прозрачность — подкладываем цвет фона сайта */
const APPLE_BG = "#f6ebd8";
const TAB_SIZES = new Set([16, 32, 48]);

export function isIconName(value: string): value is IconName {
  return (ICON_NAMES as readonly string[]).includes(value);
}

export interface IconSources {
  main: string | null;
  small: string | null;
}

export async function getIconSources(): Promise<IconSources> {
  const s = await prisma.settings.findUnique({ where: { id: "main" }, select: { faviconUrl: true, faviconSmallUrl: true } });
  return { main: s?.faviconUrl ?? null, small: s?.faviconSmallUrl ?? null };
}

/** Версия набора иконок: меняется при загрузке новых файлов — браузеры берут свежие */
export function iconVersion(sources: IconSources): string {
  return createHash("sha1").update(`${sources.main ?? ""}|${sources.small ?? ""}`).digest("hex").slice(0, 10);
}

const UPLOADS_ROOT = path.join(process.cwd(), "public", "uploads");

/** Исходный файл: из папки загрузок или из S3 (только https) */
async function readSource(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith("/uploads/")) {
      const file = path.normalize(path.join(UPLOADS_ROOT, url.slice("/uploads/".length)));
      if (!file.startsWith(UPLOADS_ROOT + path.sep)) return null;
      return await readFile(file);
    }
    if (url.startsWith("https://")) {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) return null;
      return Buffer.from(await response.arrayBuffer());
    }
  } catch {
    // нет файла — запасная иконка
  }
  return null;
}

/** Запасная иконка, пока ничего не загружено: «L» на бордовом */
const FALLBACK_SVG = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="64" fill="#7a1f1f"/><rect x="12" y="12" width="488" height="488" rx="56" fill="none" stroke="#c7a15a" stroke-width="12"/><text x="256" y="355" text-anchor="middle" font-family="Georgia, serif" font-size="300" font-style="italic" font-weight="700" fill="#f2c14e">L</text></svg>`
);

const cache = new Map<string, Buffer>();
const CACHE_LIMIT = 40;

async function render(source: Buffer, size: number, background: string | null): Promise<Buffer> {
  let image = sharp(source, { density: 300 }).resize(size, size, {
    fit: "contain",
    background: background ?? { r: 0, g: 0, b: 0, alpha: 0 },
    kernel: size <= 48 ? "lanczos3" : "lanczos3",
  });
  if (background) image = image.flatten({ background });
  return image.png({ compressionLevel: 9, palette: size <= 48 }).toBuffer();
}

/** PNG нужного размера */
export async function iconPng(name: IconName, sources?: IconSources): Promise<Buffer> {
  const src = sources ?? (await getIconSources());
  const size = SIZES[name];
  const url = TAB_SIZES.has(size) ? (src.small ?? src.main) : src.main;
  const key = `${url ?? "fallback"}|${name}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const source = (url ? await readSource(url) : null) ?? FALLBACK_SVG;
  let out: Buffer;
  try {
    out = await render(source, size, name === "apple-180.png" ? APPLE_BG : null);
  } catch {
    // Файл не читается как картинка (например, ICO) — запасная иконка
    out = await render(FALLBACK_SVG, size, name === "apple-180.png" ? APPLE_BG : null);
  }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}

/** favicon.ico: PNG-картинки 16, 32 и 48 в одном файле (формат ICO с PNG внутри) */
export async function faviconIco(sources?: IconSources): Promise<Buffer> {
  const src = sources ?? (await getIconSources());
  const images = await Promise.all((["icon-16.png", "icon-32.png", "icon-48.png"] as const).map((n) => iconPng(n, src)));
  return buildIco(images.map((data, i) => ({ size: [16, 32, 48][i], data })));
}

export function buildIco(images: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

/** Проверка загружаемого файла иконки: картинка, читается, нужного размера */
export async function checkIconUpload(buffer: Buffer, kind: "favicon" | "faviconSmall"): Promise<string | null> {
  try {
    const meta = await sharp(buffer, { density: 300 }).metadata();
    if (meta.format === "svg") return null;
    const min = kind === "favicon" ? 512 : 32;
    const side = Math.min(meta.width ?? 0, meta.height ?? 0);
    if (side < min) return kind === "favicon" ? `Нужна картинка не меньше 512×512 (сейчас ${meta.width}×${meta.height})` : `Нужна картинка не меньше 32×32 (сейчас ${meta.width}×${meta.height})`;
    return null;
  } catch {
    return "Не удалось прочитать картинку. Подойдёт PNG, WEBP, JPG или SVG (ICO не подходит — из него не нарезать размеры)";
  }
}

/** Ссылки на иконки для <head>: вкладка, iPhone */
export function iconMetadata(sources: IconSources) {
  const v = iconVersion(sources);
  return {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: `/icons/icon-32.png?v=${v}`, sizes: "32x32", type: "image/png" },
      { url: `/icons/icon-16.png?v=${v}`, sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: `/icons/apple-180.png?v=${v}`, sizes: "180x180", type: "image/png" }],
  };
}

/** Иконки для манифеста (Android, установка как приложения) */
export function manifestIcons(sources: IconSources) {
  const v = iconVersion(sources);
  return [
    { src: `/icons/icon-192.png?v=${v}`, sizes: "192x192", type: "image/png", purpose: "any" as const },
    { src: `/icons/icon-512.png?v=${v}`, sizes: "512x512", type: "image/png", purpose: "any" as const },
  ];
}
