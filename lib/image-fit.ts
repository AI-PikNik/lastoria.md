/**
 * Как показывать фото товара в рамке: пицца и блюда заполняют рамку (cover),
 * напитки и алкоголь — целиком (contain): вертикальные фото бутылок и банок
 * в рамке 4:3 иначе теряют верх и низ.
 */
export type ImageFit = "cover" | "contain";

export function imageFitFor(kind: string | null | undefined): ImageFit {
  return kind === "DRINK" || kind === "ALCOHOL" ? "contain" : "cover";
}

/** Классы для <Image fill>: contain — с полями и на белом фоне */
export function imageFitClass(fit: ImageFit): string {
  return fit === "contain" ? "object-contain p-1.5 sm:p-3" : "object-cover";
}
