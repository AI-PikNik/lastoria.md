/**
 * Печать без окна через Open ESC/POS (Android): ссылка формата из README
 * приложения («Using through an intent»):
 *   intent://#Intent;scheme=print-intent;S.content=<base64(gzip(JSON[html]))>;end
 * Печатает на принтер, выбранный в приложении по умолчанию.
 */

async function gzipBase64(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * JSON только из ASCII: всё, что не латиница, — escape-последовательностью
 * \uXXXX. Open ESC/POS распаковывает данные кусками по 32 байта и каждый кусок
 * переводит в текст отдельно — русская буква (2 байта UTF-8) на стыке кусков
 * превращалась в «��». ASCII-символ разрезать нельзя, а \uXXXX раскодирует
 * JSON-парсер приложения.
 */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** pages — HTML-документы; каждый печатается отдельным куском ленты */
export async function buildPrintIntentUrl(pages: string[]): Promise<string> {
  const content = await gzipBase64(asciiJson(pages));
  return `intent://#Intent;scheme=print-intent;S.content=${encodeURIComponent(content)};end`;
}
