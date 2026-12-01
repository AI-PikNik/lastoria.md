"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { ImageFit } from "@/lib/image-fit";
import { ProductPhoto } from "./product-photo";

export function ProductGallery({ images, alt, fit = "cover" }: { images: string[]; alt: string; fit?: ImageFit }) {
  const [active, setActive] = React.useState(0);
  const current = images[active];

  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface gold-frame shadow-card sm:aspect-[4/3] lg:aspect-square">
        {current ? (
          <ProductPhoto src={current} alt={alt} fit={fit} priority sizes="(max-width: 1023px) 100vw, 520px" />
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
                <ProductPhoto src={url} alt="" fit={fit} sizes="80px" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
