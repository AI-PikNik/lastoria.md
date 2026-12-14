import qrcode from "qrcode-generator";

/**
 * QR-код в SVG без внешних сервисов. Уровень коррекции H (до 30 % повреждений):
 * надпись в центре закрывает около 5 % кода — сканер восстанавливает его.
 *
 * Белое поле вокруг кода («тихая зона») обрезать нельзя: по контрасту с ним
 * сканер находит границы кода. В круглом дизайне тихая зона — белое кольцо
 * в 4 модуля вокруг кода, а узор за ним — украшение, не данные.
 */
export type QrStyle = "square" | "round";

export interface QrOptions {
  style?: QrStyle;
  /** Надпись в центре, например «SCAN ME» (до 2 строк по пробелу); пусто — без надписи */
  label?: string | null;
  /** Подпись под кодом, например «La Storia»; пусто — без подписи */
  caption?: string | null;
  color?: string;
  /** Белое поле квадратного кода, модулей (по стандарту — 4) */
  margin?: number;
}

const FONT = "Arial, Helvetica, sans-serif";

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** Псевдослучайные числа с семенем: узор круглого кода одинаков для одной ссылки */
function seededRandom(text: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Надпись в центре: белая плашка с уголками-скобками, как «SCAN ME» на наклейках */
function centerLabel(label: string, cx: number, cy: number, modules: number, color: string): string {
  const lines = label.trim().toUpperCase().split(/\s+/).slice(0, 2);
  const longest = Math.max(...lines.map((l) => l.length));
  // Плашка ~ 26 % ширины кода (≈ 5–7 % площади) — в пределах коррекции H
  const w = Math.round(modules * 0.26);
  const h = Math.round(modules * (lines.length > 1 ? 0.22 : 0.14));
  const x = cx - w / 2;
  const y = cy - h / 2;
  const font = Math.min((h * 0.78) / lines.length, (w * 0.8) / Math.max(longest * 0.62, 1));
  const c = Math.max(w * 0.14, 1); // длина уголка
  const sw = Math.max(modules * 0.012, 0.35);
  const p = sw; // отступ уголков от края плашки
  const corners =
    `M${x + p} ${y + p + c}V${y + p}H${x + p + c}` +
    `M${x + w - p - c} ${y + p}H${x + w - p}V${y + p + c}` +
    `M${x + w - p} ${y + h - p - c}V${y + h - p}H${x + w - p - c}` +
    `M${x + p + c} ${y + h - p}H${x + p}V${y + h - p - c}`;
  const text = lines
    .map((line, i) => {
      const ty = cy + (i - (lines.length - 1) / 2) * font * 1.05;
      return `<text x="${cx}" y="${ty}" font-family="${FONT}" font-weight="700" font-size="${font.toFixed(2)}" text-anchor="middle" dominant-baseline="central" fill="${color}">${escapeXml(line)}</text>`;
    })
    .join("");
  return (
    `<rect x="${x - 0.5}" y="${y - 0.5}" width="${w + 1}" height="${h + 1}" rx="1" fill="#fff"/>` +
    `<path d="${corners}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>` +
    text
  );
}

function captionText(caption: string, cx: number, y: number, width: number, height: number, color: string): string {
  const font = Math.min(height * 0.62, (width * 0.9) / Math.max(caption.length * 0.55, 1));
  return `<text x="${cx}" y="${y + height / 2}" font-family="${FONT}" font-size="${font.toFixed(2)}" text-anchor="middle" dominant-baseline="central" fill="${color}">${escapeXml(caption)}</text>`;
}

export function qrSvg(text: string, options: QrOptions = {}): string {
  const style = options.style ?? "square";
  const color = options.color ?? "#000";
  const label = options.label?.trim() || "";
  const caption = options.caption?.trim() || "";
  const qr = qrcode(0, "H");
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const cells = (offset: number) => {
    let path = "";
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (qr.isDark(row, col)) path += `M${col + offset} ${row + offset}h1v1h-1z`;
      }
    }
    return path;
  };

  if (style === "round") {
    const gap = 4; // тихая зона внутри круга — 4 модуля, как требует стандарт
    const half = n / 2 + gap;
    const radius = Math.ceil(half * Math.SQRT2) + 1;
    const ring = 0.9;
    const size = 2 * (radius + 2);
    const cx = size / 2;
    const origin = cx - n / 2;
    // Узор вокруг кода — по той же сетке, только в кольце между тихой зоной и краем круга
    const rand = seededRandom(text);
    let decor = "";
    const from = Math.floor(origin - (radius - n / 2) - 1);
    const to = Math.ceil(origin + n + (radius - n / 2) + 1);
    for (let gy = from; gy < to; gy++) {
      for (let gx = from; gx < to; gx++) {
        const mx = gx + 0.5 - cx;
        const my = gy + 0.5 - cx;
        const insideQuiet = Math.abs(mx) < half && Math.abs(my) < half;
        if (insideQuiet || Math.hypot(mx, my) > radius - 1.6) continue;
        if (rand() < 0.48) decor += `M${gx} ${gy}h1v1h-1z`;
      }
    }
    const capH = caption ? size * 0.2 : 0;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size + capH}" shape-rendering="crispEdges">` +
      `<rect width="${size}" height="${size + capH}" fill="#fff"/>` +
      `<circle cx="${cx}" cy="${cx}" r="${radius}" fill="#fff" stroke="${color}" stroke-width="${ring}" shape-rendering="geometricPrecision"/>` +
      `<path d="${decor}${cells(origin)}" fill="${color}"/>` +
      (label ? `<g shape-rendering="geometricPrecision">${centerLabel(label, cx, cx, n, color)}</g>` : "") +
      (caption ? `<g shape-rendering="geometricPrecision">${captionText(caption, cx, size - 1, size, capH, color)}</g>` : "") +
      `</svg>`
    );
  }

  const margin = options.margin ?? 4;
  const size = n + margin * 2;
  const capH = caption ? size * 0.16 : 0;
  const cx = size / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size + capH}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size + capH}" fill="#fff"/>` +
    `<path d="${cells(margin)}" fill="${color}"/>` +
    (label ? `<g shape-rendering="geometricPrecision">${centerLabel(label, cx, cx, n, color)}</g>` : "") +
    (caption ? `<g shape-rendering="geometricPrecision">${captionText(caption, cx, size - margin * 0.6, size, capH, color)}</g>` : "") +
    `</svg>`
  );
}
