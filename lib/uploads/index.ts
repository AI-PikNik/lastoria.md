import {
  ALLOWED_BRAND_MIME_TYPES,
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_SIZE_BYTES,
} from "@/lib/constants";
import { LocalStorageAdapter } from "./local";
import { S3StorageAdapter } from "./s3";
import type { StorageAdapter, UploadResult } from "./types";

export type { StorageAdapter, UploadResult } from "./types";

let adapter: StorageAdapter | undefined;

export function getStorageAdapter(): StorageAdapter {
  if (adapter) return adapter;

  adapter =
    process.env.UPLOAD_PROVIDER === "s3"
      ? new S3StorageAdapter()
      : new LocalStorageAdapter();

  return adapter;
}

export class UploadValidationError extends Error {}

export function validateImageFile(file: File) {
  if (!ALLOWED_UPLOAD_MIME_TYPES.includes(file.type)) {
    throw new UploadValidationError(
      "Допустимые форматы изображений: JPG, PNG, WEBP"
    );
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new UploadValidationError("Максимальный размер файла — 5 МБ");
  }
}

/**
 * Тип файла по его содержимому (первые байты), а не по заявлению браузера:
 * иначе под видом картинки можно загрузить HTML или скрипт.
 */
export function detectFileType(head: Uint8Array): "jpeg" | "png" | "webp" | "ico" | "svg" | null {
  const at = (i: number) => head[i];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "jpeg";
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (at(0) === 0 && at(1) === 0 && at(2) === 1 && at(3) === 0) return "ico";
  const text = new TextDecoder().decode(head).replace(/^\uFEFF/, "").trimStart().toLowerCase();
  if (text.startsWith("<svg") || ((text.startsWith("<?xml") || text.startsWith("<!--")) && text.includes("<svg"))) return "svg";
  return null;
}

const MIME_BY_TYPE = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  ico: ["image/x-icon", "image/vnd.microsoft.icon"],
  svg: "image/svg+xml",
} as const;

/** SVG без скриптов, обработчиков событий и внешних ссылок на код */
export function isSafeSvg(source: string): boolean {
  return !/<script|<foreignobject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object|<!entity/i.test(source);
}

/** Содержимое файла совпадает с заявленным типом и он из разрешённых */
export async function assertFileContent(file: File, allowed: readonly string[]): Promise<void> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  const type = detectFileType(buffer.slice(0, 512));
  const mimes = type ? ([] as string[]).concat(MIME_BY_TYPE[type]) : [];
  if (!type || !mimes.includes(file.type) || !allowed.includes(file.type)) {
    throw new UploadValidationError("Файл не похож на изображение заявленного формата");
  }
  if (type === "svg" && !isSafeSvg(new TextDecoder().decode(buffer))) {
    throw new UploadValidationError("SVG содержит скрипты или активные элементы — сохраните его без них");
  }
}

export async function uploadImage(
  file: File,
  folder = "products"
): Promise<UploadResult> {
  validateImageFile(file);
  await assertFileContent(file, ALLOWED_UPLOAD_MIME_TYPES);
  return getStorageAdapter().upload(file, folder);
}

/** Логотип / favicon: дополнительно SVG и ICO, до 1 МБ */
export async function uploadBrandFile(file: File): Promise<UploadResult> {
  if (!ALLOWED_BRAND_MIME_TYPES.includes(file.type)) {
    throw new UploadValidationError("Допустимые форматы: JPG, PNG, WEBP, SVG, ICO");
  }
  if (file.size > 1024 * 1024) {
    throw new UploadValidationError("Максимальный размер логотипа/иконки — 1 МБ");
  }
  await assertFileContent(file, ALLOWED_BRAND_MIME_TYPES);
  return getStorageAdapter().upload(file, "brand");
}

/** Ключ файла в хранилище по его публичному URL (/uploads/products/x.jpg → products/x.jpg) */
export function uploadKeyFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("/uploads/")) return url.slice("/uploads/".length);
  const s3Base = process.env.S3_PUBLIC_URL?.replace(/\/$/, "");
  if (s3Base && url.startsWith(`${s3Base}/`)) return url.slice(s3Base.length + 1);
  return null;
}
