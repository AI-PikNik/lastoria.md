#!/usr/bin/env node
/**
 * Инструмент разработчика: все строки, которые админка переводит через tt(),
 * и есть ли у них английский перевод. Использование:
 *   node scripts/i18n-keys.mjs            — отчёт о недостающих
 *   node scripts/i18n-keys.mjs --missing  — только недостающие (JSON)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");

export function collectKeys(root = process.cwd()) {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) files.push(full);
    }
  };
  ["app/admin", "components/admin"].forEach((d) => walk(path.join(root, d)));
  const keys = new Set();
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (!src.includes("tt(")) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n) => {
      if (ts.isCallExpression(n) && n.expression.getText(sf) === "tt" && n.arguments[0]) {
        const a = n.arguments[0];
        if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) keys.add(a.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return keys;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const en = readFileSync("lib/admin-i18n/en.ts", "utf8");
  const missing = [...collectKeys()].filter((k) => !en.includes(JSON.stringify(k)));
  console.log(process.argv.includes("--missing") ? JSON.stringify(missing, null, 1) : `не переведено: ${missing.length}`);
}
