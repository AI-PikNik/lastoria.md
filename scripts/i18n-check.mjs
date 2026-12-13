#!/usr/bin/env node
/** Инструмент разработчика: русские строки интерфейса, ещё не обёрнутые в tt("…"). Использование: node scripts/i18n-check.mjs <файлы> */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const ts = createRequire(import.meta.url)("typescript");
const CYR = /[А-Яа-яЁё]/;
for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const inTt = (n) => { for (let p = n.parent; p; p = p.parent) if (ts.isCallExpression(p) && /^(tt|t)$/.test(p.expression.getText(sf))) return true; return false; };
  const visit = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) || ts.isTemplateExpression(n)) && CYR.test(n.getText(sf)) && !inTt(n)) {
      const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
      out.push(`${line + 1}: ${n.getText(sf).replace(/\s+/g, " ").slice(0, 90)}`);
      if (!ts.isTemplateExpression(n)) return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (out.length) console.log(`== ${file}\n${out.join("\n")}`);
}
