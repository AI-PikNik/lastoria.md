/**
 * CSV для 1С, Excel и других учётных систем — без зависимостей.
 * Разделитель «;» и десятичная запятая — так CSV открывают Excel и 1С с
 * русскими/румынскими региональными настройками; «,» — с точкой.
 */
export type CsvSeparator = ";" | "," | "\t";
export type CsvEncoding = "utf8" | "cp1251";
export type CsvCell = string | number | null | undefined;

export function parseSeparator(value: string | null | undefined): CsvSeparator {
  return value === "comma" ? "," : value === "tab" ? "\t" : ";";
}

export function parseEncoding(value: string | null | undefined): CsvEncoding {
  return value === "cp1251" ? "cp1251" : "utf8";
}

function cell(value: CsvCell, separator: CsvSeparator): string {
  if (value == null) return "";
  if (typeof value === "number") {
    const text = String(Math.round(value * 1000) / 1000);
    return separator === ";" ? text.replace(".", ",") : text;
  }
  // Защита от формул в Excel/1С: «=», «+», «-», «@», табуляция и перевод строки в начале
  // текста (данные приходят от покупателей). Число со знаком минус — не формула.
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+([.,]\d+)?( [\p{L}.]+)?$/u.test(value) ? `'${value}` : value;
  return /["\r\n]/.test(safe) || safe.includes(separator) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: CsvCell[][], separator: CsvSeparator = ";"): string {
  return [header, ...rows].map((row) => row.map((v) => cell(v, separator)).join(separator)).join("\r\n") + "\r\n";
}

/** Windows-1251: кириллица и типографские знаки; румынские ă â î ș ț — без диакритики */
const CP1251_EXTRA: Record<string, number> = {
  "Ђ": 0x80, "Ѓ": 0x81, "‚": 0x82, "ѓ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "€": 0x88, "‰": 0x89,
  "Љ": 0x8a, "‹": 0x8b, "Њ": 0x8c, "Ќ": 0x8d, "Ћ": 0x8e, "Џ": 0x8f, "ђ": 0x90, "‘": 0x91, "’": 0x92, "“": 0x93,
  "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99, "љ": 0x9a, "›": 0x9b, "њ": 0x9c, "ќ": 0x9d, "ћ": 0x9e,
  "џ": 0x9f, " ": 0xa0, "Ў": 0xa1, "ў": 0xa2, "Ј": 0xa3, "¤": 0xa4, "Ґ": 0xa5, "¦": 0xa6, "§": 0xa7, "Ё": 0xa8,
  "©": 0xa9, "Є": 0xaa, "«": 0xab, "¬": 0xac, "­": 0xad, "®": 0xae, "Ї": 0xaf, "°": 0xb0, "±": 0xb1, "І": 0xb2,
  "і": 0xb3, "ґ": 0xb4, "µ": 0xb5, "¶": 0xb6, "·": 0xb7, "ё": 0xb8, "№": 0xb9, "є": 0xba, "»": 0xbb, "ј": 0xbc,
  "Ѕ": 0xbd, "ѕ": 0xbe, "ї": 0xbf,
};

export function encodeCp1251(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else if (code >= 0x410 && code <= 0x44f) out.push(code - 0x350);
    else if (CP1251_EXTRA[ch] !== undefined) out.push(CP1251_EXTRA[ch]);
    else {
      // Буква с диакритикой → без неё (ș → s, ă → a); остальное → «?»
      const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      out.push(...(base && base.codePointAt(0)! < 0x80 ? [...base].map((c) => c.charCodeAt(0)) : [0x3f]));
    }
  }
  return Uint8Array.from(out);
}

/** Байты файла: UTF-8 с BOM (иначе Excel не узнает кодировку) или Windows-1251 */
export function encodeCsv(text: string, encoding: CsvEncoding): Uint8Array {
  if (encoding === "cp1251") return encodeCp1251(text);
  const body = new TextEncoder().encode(text);
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

/** Дата и время по Кишинёву для 1С: 31.12.2026 18:05:00 */
export function exportDateTime(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Chisinau",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}
