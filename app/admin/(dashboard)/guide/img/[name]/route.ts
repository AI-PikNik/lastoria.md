import { readFile } from "node:fs/promises";
import path from "node:path";

/** Скриншоты встроенного руководства (docs/images) */
const ROOT = path.join(process.cwd(), "docs", "images");

export async function GET(_request: Request, ctx: RouteContext<"/admin/guide/img/[name]">) {
  const { name } = await ctx.params;
  if (!/^[a-z0-9-]+\.png$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const body = await readFile(path.join(ROOT, name));
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
