import { iconPng, isIconName } from "@/lib/favicon";

/**
 * Иконки сайта нужного размера: /icons/icon-32.png, /icons/apple-180.png…
 * В ссылках на странице есть ?v=<версия> — при загрузке новой иконки адрес
 * меняется, поэтому кэш можно держать долго.
 */
export async function GET(request: Request, { params }: RouteContext<"/icons/[name]">) {
  const { name } = await params;
  if (!isIconName(name)) return new Response("Not found", { status: 404 });
  const body = await iconPng(name);
  const versioned = new URL(request.url).searchParams.has("v");
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
