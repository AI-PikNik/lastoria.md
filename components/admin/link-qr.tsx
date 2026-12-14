"use client";

import * as React from "react";
import { toast } from "sonner";
import { Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { qrSvg, type QrStyle } from "@/lib/qr";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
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
      data-view-ok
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

const STYLE_KEY = "admin.qr.style";

interface QrDesign {
  style: QrStyle;
  label: string;
  caption: string;
  color: string;
}

const COLORS = [
  ["#000000", "Чёрный"],
  ["#7a1f1f", "Бордовый (как сайт)"],
] as const;

function readDesign(fallbackCaption: string): QrDesign {
  const base: QrDesign = { style: "square", label: "", caption: "", color: "#000000" };
  try {
    const saved = JSON.parse(localStorage.getItem(STYLE_KEY) ?? "null") as Partial<QrDesign> | null;
    if (saved && typeof saved === "object") {
      return {
        style: saved.style === "round" ? "round" : "square",
        label: typeof saved.label === "string" ? saved.label.slice(0, 16) : "",
        caption: typeof saved.caption === "string" ? saved.caption.slice(0, 30) : fallbackCaption,
        color: COLORS.some(([c]) => c === saved.color) ? saved.color! : "#000000",
      };
    }
  } catch {
    // приватный режим — выбор не запомнится
  }
  return base;
}

/**
 * QR-код ссылки: дизайн (квадратный или круглый с узором, надпись в центре,
 * подпись снизу, цвет), SVG для типографии и PNG 2048 px. Выбор дизайна
 * запоминается в этом браузере.
 */
export function LinkQr({ url, filename, defaultCaption = "" }: { url: string; filename: string; defaultCaption?: string }) {
  const tt = useAdminT();
  const [design, setDesign] = React.useState<QrDesign>({ style: "square", label: "", caption: "", color: "#000000" });
  React.useEffect(() => {
    // Настройки браузера доступны только после первой отрисовки
    queueMicrotask(() => setDesign(readDesign(defaultCaption)));
  }, [defaultCaption]);
  const update = (patch: Partial<QrDesign>) =>
    setDesign((d) => {
      const next = { ...d, ...patch };
      try {
        localStorage.setItem(STYLE_KEY, JSON.stringify(next));
      } catch {
        // не сохранилось — не страшно
      }
      return next;
    });
  const svg = React.useMemo(() => qrSvg(url, design), [url, design]);

  const downloadPng = async () => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    // Высота — по пропорциям рисунка (с подписью он выше, чем шире)
    const [, , vw, vh] = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 1 1").split(" ").map(Number);
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = Math.round((2048 * vh) / vw);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && download(blob, `${filename}.png`), "image/png");
  };

  return (
    // Скачать QR и подобрать дизайн можно и в режиме просмотра — данные не меняются
    <div className="space-y-3" data-view-ok>
      <div
        className="mx-auto w-full max-w-[260px] overflow-hidden rounded-lg border border-border bg-white [&>svg]:h-auto [&>svg]:w-full"
        role="img"
        aria-label={tt("QR-код: {0}", { 0: url })}
        dangerouslySetInnerHTML={{ __html: svg }}
      />

      <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
        <div className="flex gap-1" role="radiogroup" aria-label={tt("Дизайн")}>
          {(
            [
              ["square", "Квадратный"],
              ["round", "Круглый с узором"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={design.style === value}
              onClick={() => update({ style: value })}
              className={cn(
                "flex-1 rounded-md border px-2 py-1.5 font-medium",
                design.style === value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary"
              )}
            >
              {tt(label)}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium">{tt("Надпись в центре")}</span>
          <div className="flex gap-1">
            <Input value={design.label} onChange={(e) => update({ label: e.target.value.slice(0, 16) })} placeholder="SCAN ME" className="h-9" />
            {!design.label && (
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => update({ label: "SCAN ME" })}>
                SCAN ME
              </Button>
            )}
          </div>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium">{tt("Подпись под кодом")}</span>
          <Input value={design.caption} onChange={(e) => update({ caption: e.target.value.slice(0, 30) })} placeholder={defaultCaption || "La Storia"} className="h-9" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium">{tt("Цвет")}</span>
          <NativeSelect value={design.color} onChange={(e) => update({ color: e.target.value })} className="h-9">
            {COLORS.map(([value, label]) => (
              <option key={value} value={value}>
                {tt(label)}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => download(new Blob([svg], { type: "image/svg+xml" }), `${filename}.svg`)}>
          <Download className="size-4" /> {tt("SVG для печати")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={downloadPng}>
          <Download className="size-4" /> PNG
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {tt("Для типографии — SVG: масштабируется без потери качества. Печатайте не меньше 2,5 × 2,5 см (круглый — от 3 см), тёмный код на светлом фоне. Белое поле вокруг кода не обрезайте — по нему сканер находит код. После печати проверьте код камерой телефона.")}
      </p>
    </div>
  );
}
