import * as FLAGS from "country-flag-icons/string/3x2";
import { Globe } from "lucide-react";

const SVG = FLAGS as unknown as Record<string, string | undefined>;

/**
 * Флаг страны рисунком SVG. Эмодзи-флаги Windows не показывает (вместо флага
 * видны буквы «MD»), поэтому берём готовые SVG из country-flag-icons (MIT).
 * Неизвестная страна — значок глобуса.
 */
export function CountryFlag({ code }: { code: string | null | undefined }) {
  const svg = code && /^[A-Za-z]{2}$/.test(code) ? SVG[code.toUpperCase()] : undefined;
  if (!svg) return <Globe className="inline-block size-4 align-[-0.15em] text-muted-foreground" aria-hidden />;
  return (
    <span
      aria-hidden
      className="inline-block h-3 w-[1.125rem] rounded-[2px] bg-cover bg-center align-[-0.05em] ring-1 ring-black/10"
      style={{ backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` }}
    />
  );
}
