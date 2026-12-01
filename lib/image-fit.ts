/**
 * Как показывать фото товара в рамке: пицца и блюда заполняют рамку (cover),
 * напитки и алкоголь — целиком (contain): фото бутылок в рамке 4:3 иначе
 * теряют крышку и дно. Пустые места по бокам заполняет то же фото, размытое
 * (components/public/product-photo.tsx), — на однотонном фоне стыка не видно.
 */
export type ImageFit = "cover" | "contain";

export function imageFitFor(kind: string | null | undefined): ImageFit {
  return kind === "DRINK" || kind === "ALCOHOL" ? "contain" : "cover";
}
