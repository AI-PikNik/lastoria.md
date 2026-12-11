import qrcode from "qrcode-generator";

/**
 * QR-код в SVG без внешних сервисов: один контур из квадратов модулей, белое
 * поле в 4 модуля (так требует стандарт — без него код хуже читается).
 * Уровень коррекции H (до 30 % повреждений): наклейку можно стилизовать,
 * поставить логотип в центр, она переживёт царапины и блики.
 */
export function qrSvg(text: string, options: { margin?: number; color?: string } = {}): string {
  const margin = options.margin ?? 4;
  const color = options.color ?? "#000";
  const qr = qrcode(0, "H");
  qr.addData(text, "Byte");
  qr.make();
  const count = qr.getModuleCount();
  const size = count + margin * 2;
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/>` +
    `<path d="${path}" fill="${color}"/></svg>`
  );
}
