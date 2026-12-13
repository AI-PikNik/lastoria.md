import { listMediaFiles } from "@/lib/actions/media";
import { MediaGrid } from "@/components/admin/media-grid";
import { getAdminT } from "@/lib/admin-i18n/server";

export default async function AdminMediaPage() {
  const tt = await getAdminT();
  const files = await listMediaFiles();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">{tt("Медиатека")}</h1>
        <p className="text-sm text-muted-foreground">
          {tt("Изображения, загруженные через редактор товаров (")}{files.length} {tt("файлов).")}
        </p>
      </div>
      <MediaGrid files={files} />
    </div>
  );
}
