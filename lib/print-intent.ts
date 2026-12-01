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

/** pages — HTML-документы; каждый печатается отдельным куском ленты */
export async function buildPrintIntentUrl(pages: string[]): Promise<string> {
  const content = await gzipBase64(JSON.stringify(pages));
  return `intent://#Intent;scheme=print-intent;S.content=${encodeURIComponent(content)};end`;
}
