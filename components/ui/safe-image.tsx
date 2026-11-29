import NextImage, { type ImageProps } from "next/image";

/**
 * next/image, но SVG отдаётся как есть, без оптимизатора картинок.
 * Обработка SVG оптимизатором отключена (next.config.ts, dangerouslyAllowSVG:
 * false) — через неё были уязвимости вплоть до выполнения кода на сервере.
 * Сами SVG раздаются маршрутом /uploads с CSP «sandbox» — скрипты в них не работают.
 */
export default function Image(props: ImageProps) {
  const src = typeof props.src === "string" ? props.src : "";
  const isSvg = /\.svg(\?|#|$)/i.test(src);
  return <NextImage {...props} unoptimized={props.unoptimized || isSvg} />;
}
