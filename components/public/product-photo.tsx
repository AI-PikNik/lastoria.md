import Image from "@/components/ui/safe-image";
import { cn } from "@/lib/utils";
import type { ImageFit } from "@/lib/image-fit";

/**
 * Фото товара в рамке (родитель — relative, с размерами).
 * cover — заполняет рамку; contain — фото целиком во всю высоту/ширину рамки,
 * а пустые места по бокам — то же фото, растянутое и размытое (подложка
 * берётся самым маленьким размером — почти ничего не весит).
 */
export function ProductPhoto({
  src,
  alt,
  fit,
  sizes,
  priority,
  className,
}: {
  src: string;
  alt: string;
  fit: ImageFit;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  // Главное фото на экране (LCP): грузится сразу и в первую очередь. В Next 16
  // «priority» устарел и не ставит fetchpriority — задаём явно
  const load = priority ? ({ loading: "eager", fetchPriority: "high" } as const) : ({ loading: "lazy" } as const);
  if (fit === "cover") {
    return <Image src={src} alt={alt} fill sizes={sizes} {...load} className={cn("object-cover", className)} />;
  }
  // Фото — в квадрате по центру (фото товаров обычно квадратные); края квадрата
  // плавно растворяются в подложке, чтобы не было видно шва
  const fade = "linear-gradient(to right, transparent, #000 7%, #000 93%, transparent)";
  return (
    <>
      <Image src={src} alt="" aria-hidden="true" fill sizes="64px" className="scale-125 object-cover blur-2xl" />
      <div
        className="absolute inset-y-0 left-1/2 aspect-square h-full max-w-full -translate-x-1/2"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
      >
        <Image src={src} alt={alt} fill sizes={sizes} {...load} className={cn("object-contain", className)} />
      </div>
    </>
  );
}
