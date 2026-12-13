"use client";

import * as React from "react";
import { toast } from "sonner";
import { Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { qrSvg } from "@/lib/qr";
import { useAdminT } from "@/components/admin/admin-i18n";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CopyLinkButton({ url, label = "Копировать" }: { url: string; label?: string }) {
  const tt = useAdminT();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast.success(tt("Ссылка скопирована"));
        } catch {
          toast.error(tt("Не удалось скопировать — выделите ссылку вручную"));
        }
      }}
    >
      <Copy className="size-4" /> {tt(label)}
    </Button>
  );
}

/** QR-код ссылки: просмотр, SVG для типографии (без потери качества) и PNG 2048 px */
export function LinkQr({ url, filename }: { url: string; filename: string }) {
  const tt = useAdminT();
  const svg = React.useMemo(() => qrSvg(url), [url]);

  const downloadPng = async () => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2048;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, 2048, 2048);
    canvas.toBlob((blob) => blob && download(blob, `${filename}.png`), "image/png");
  };

  return (
    <div className="space-y-3">
      <div
        className="mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-lg border border-border bg-white [&>svg]:size-full"
        role="img"
        aria-label={tt("QR-код: {0}", { 0: url })}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => download(new Blob([svg], { type: "image/svg+xml" }), `${filename}.svg`)}>
          <Download className="size-4" /> {tt("SVG для печати")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={downloadPng}>
          <Download className="size-4" /> PNG
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {tt("Для типографии — SVG: масштабируется без потери качества. Печатайте не меньше 2,5 × 2,5 см, тёмный код на светлом фоне, белое поле вокруг не обрезайте.")}
      </p>
    </div>
  );
}
