import { requireModule } from "@/lib/auth-guard";
import Link from "next/link";
import { listMediaFiles } from "@/lib/actions/media";
import { MediaGrid } from "@/components/admin/media-grid";
import { getAdminT } from "@/lib/admin-i18n/server";
import { formatFileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Файлов на странице: превью грузятся только для них (раньше — все файлы сразу, в оригинальном размере) */
const PAGE_SIZE = 48;

/** Подписи папок загрузок */
const FOLDER_LABELS: Record<string, string> = {
  products: "Товары",
  categories: "Группы товаров",
  locations: "Заведения",
  promos: "Акции",
  brand: "Оформление сайта",
  seed: "Демо-данные",
};

export default async function AdminMediaPage({ searchParams }: PageProps<"/admin/media">) {
  await requireModule("media");
  const tt = await getAdminT();
  const params = await searchParams;
  const all = await listMediaFiles();

  const folderOf = (key: string) => (key.includes("/") ? key.split("/")[0] : "");
  const folders = [...new Set(all.map((f) => folderOf(f.key)))].filter(Boolean).sort();
  const folder = typeof params.folder === "string" && folders.includes(params.folder) ? params.folder : "";
  const filtered = folder ? all.filter((f) => folderOf(f.key) === folder) : all;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.page) || 1), pages);
  const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalSize = filtered.reduce((sum, f) => sum + f.size, 0);
  const href = (p: number, f = folder) => {
    const q = new URLSearchParams();
    if (f) q.set("folder", f);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/admin/media${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Медиатека")}</h1>
        <p className="text-sm text-muted-foreground">
          {tt("Загруженные изображения: {0} · {1}", { 0: filtered.length, 1: formatFileSize(totalSize, tt) })}
        </p>
      </div>

      {folders.length > 1 && (
        <nav className="no-scrollbar flex gap-2 overflow-x-auto" aria-label={tt("Папки")}>
          {["", ...folders].map((f) => (
            <Link
              key={f || "all"}
              href={href(1, f)}
              aria-current={f === folder ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium",
                f === folder ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"
              )}
            >
              {f ? tt(FOLDER_LABELS[f] ?? f) : tt("Все")}
            </Link>
          ))}
        </nav>
      )}

      <MediaGrid key={`${folder}-${page}`} files={items} />

      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-2" aria-label={tt("Страницы медиатеки")}>
          {page > 1 && (
            <Link href={href(page - 1)} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary">
              {tt("← Назад")}
            </Link>
          )}
          <span className="px-2 text-sm text-muted-foreground">{tt("Стр. {0} из {1}", { 0: page, 1: pages })}</span>
          {page < pages && (
            <Link href={href(page + 1)} className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-secondary">
              {tt("Вперёд →")}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
