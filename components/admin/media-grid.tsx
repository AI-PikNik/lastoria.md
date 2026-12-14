"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Image from "@/components/ui/safe-image";
import { formatFileSize } from "@/lib/format";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteMediaFile, type MediaFile } from "@/lib/actions/media";
import { askConfirm } from "@/components/admin/confirm-dialog";
import { useAdminT } from "@/components/admin/admin-i18n";

export function MediaGrid({ files }: { files: MediaFile[] }) {
  const tt = useAdminT();
  const router = useRouter();
  const [items, setItems] = React.useState(files);

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(window.location.origin + url);
      toast.success(tt("Ссылка скопирована"));
    } catch {
      toast.error(tt("Не удалось скопировать"));
    }
  };

  const remove = async (key: string) => {
    if (!(await askConfirm(tt("Удалить файл?")))) return;
    const result = await deleteMediaFile(key);
    if (!result.ok) {
      toast.error(tt(result.error ?? "Не удалось удалить"));
      return;
    }
    setItems((prev) => prev.filter((f) => f.key !== key));
    toast.success(tt("Файл удалён"));
    router.refresh();
  };

  if (items.length === 0) {
    return <p className="text-muted-foreground">{tt("Загруженных файлов пока нет.")}</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
      {items.map((file) => (
        <div key={file.key} className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="relative aspect-square bg-muted">
            {/* Превью через оптимизатор картинок: ~10–30 КБ вместо оригинала (может быть несколько МБ),
                и только когда карточка близко к экрану */}
            <Image
              src={file.url}
              alt={file.key}
              fill
              loading="lazy"
              sizes="(max-width: 639px) 50vw, (max-width: 1023px) 25vw, 200px"
              className="object-cover"
            />
          </div>
          <div className="flex items-center justify-between p-2">
            <span className="min-w-0 truncate text-xs text-muted-foreground" title={file.key}>
              {file.key.split("/").pop()}
              <span className="block">{formatFileSize(file.size, tt)}</span>
            </span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" onClick={() => copyUrl(file.url)} aria-label={tt("Скопировать ссылку")}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => remove(file.key)} aria-label={tt("Удалить")}>
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
