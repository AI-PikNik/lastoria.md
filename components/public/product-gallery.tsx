"use client";

import * as React from "react";
import Image from "@/components/ui/safe-image";
import { cn } from "@/lib/utils";
import { imageFitClass, type ImageFit } from "@/lib/image-fit";

export function ProductGallery({ images, alt, fit = "cover" }: { images: string[]; alt: string; fit?: ImageFit }) {
  const [active, setActive] = React.useState(0);
  const current = images[active];

  return (
    <div>
      <div
        className={cn(
          "relative aspect-square overflow-hidden rounded-xl gold-frame shadow-card sm:aspect-[4/3] lg:aspect-square",
          fit === "contain" ? "bg-white" : "bg-surface"
        )}
      >
        {current ? (
          <Image
            src={current}
            alt={alt}
            fill
            priority
            sizes="(max-width: 1023px) 100vw, 520px"
            className={imageFitClass(fit)}
          />
        ) : (
          <span className="flex h-full items-center justify-center font-display text-5xl italic text-gold">La Storia</span>
        )}
      </div>
      {images.length > 1 && (
        <ul className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
          {images.map((url, index) => (
            <li key={url}>
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-label={`${alt} — ${index + 1}/${images.length}`}
                aria-pressed={index === active}
                className={cn(
                  "relative block size-16 overflow-hidden rounded-md border-2 sm:size-20",
                  index === active ? "border-primary" : "border-transparent opacity-80 hover:opacity-100"
                )}
              >
                <Image src={url} alt="" fill sizes="80px" className={fit === "contain" ? "bg-white object-contain p-1" : "object-cover"} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
